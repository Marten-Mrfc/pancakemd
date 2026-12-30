import { type Expression, type Node, type ObjectExpression, type Property, type SpreadElement, parse } from "acorn";
import { VOID, attribute, escape } from "../packages/pancakemd/src/jsx-runtime";

/**
 * Turns the tags of a component into text when the package is made. `<p class="pc-a">{title}</p>` becomes
 * `raw('<p class="pc-a">' + childHtml(title) + "</p>")`, so a page only works out what differs.
 * Components in it and tags with `{...props}` stay calls to `jsx`.
 */
const JSX = /^jsxs?_\w+$/;
const FRAGMENT = /^Fragment_\w+$/;
const RUNTIME = 'import { attribute as $attribute, childHtml as $child, escape as $escape, raw as $raw } from "pancakemd/jsx-runtime";\n';
const COMPARES = new Set(["===", "!==", "==", "!=", "<", ">", "<=", ">=", "in", "instanceof"]);

const transpiler = new Bun.Transpiler({
	loader: "tsx",
	target: "bun",
	tsconfig: { compilerOptions: { jsx: "react-jsx", jsxImportSource: "pancakemd" } },
});

/** Text that is known now, or code that gives text. */
type Piece = { text: string } | { code: string };
type Item = Expression | SpreadElement | null | undefined;

export function jsxToStrings(source: string): string {
	const code = transpiler.transformSync(source);
	const result = new Writer(code).code(parse(code, { ecmaVersion: "latest", sourceType: "module" }));
	const calls = [...new Set(result.match(/\b(?:jsxs?|Fragment)_\w+/g))].map((name) => `${name.replace(/_\w+$/, "")} as ${name}`);
	return `${RUNTIME}${calls.length > 0 ? `import { ${calls.join(", ")} } from "pancakemd/jsx-runtime";\n` : ""}${result}`;
}

class Writer {
	constructor(private readonly source: string) {}

	/** The code of a node, with the tags in it as text. */
	code(node: Node): string {
		const tag = this.tag(node);
		if (tag) {
			return `$raw(${joined(tag)})`;
		}
		let result = "";
		let from = node.start;
		for (const child of childrenOf(node)) {
			if (child.start < from) {
				continue;
			}
			result += this.source.slice(from, child.start) + this.code(child);
			from = child.end;
		}
		return result + this.source.slice(from, node.end);
	}

	/** Undefined for everything but a tag of which all attributes are known by name. */
	private tag(node: Node): Piece[] | undefined {
		const call = jsxCall(node);
		if (call?.type.type !== "Literal") {
			return undefined;
		}
		const name = String(call.type.value);
		const pieces: Piece[] = [{ text: `<${name}` }];
		let children: Piece[] = [];
		for (const property of call.props.properties) {
			const key = property.type === "Property" && keyOf(property);
			if (!key) {
				return undefined;
			}
			if (key === "children") {
				children = this.child((property as Property).value);
			} else {
				pieces.push(...this.attribute(key, (property as Property).value));
			}
		}
		pieces.push({ text: ">" });
		return VOID.has(name) ? pieces : [...pieces, ...children, { text: `</${name}>` }];
	}

	private attribute(name: string, value: Expression): Piece[] {
		const known = constant(value);
		if (known) {
			return [{ text: attribute(name, known.value) }];
		}
		if (value.type === "ConditionalExpression") {
			return [this.choice(value.test, this.attribute(name, value.consequent), this.attribute(name, value.alternate))];
		}
		if (value.type === "TemplateLiteral") {
			return [{ text: ` ${name}="` }, { code: `$escape(${this.code(value)})` }, { text: '"' }];
		}
		return [{ code: `$attribute(${JSON.stringify(name)}, ${this.code(value)})` }];
	}

	private child(node: Item): Piece[] {
		if (!node) {
			return [];
		}
		const known = constant(node);
		if (known) {
			return [{ text: typeof known.value === "boolean" || known.value == null ? "" : escape(String(known.value)) }];
		}
		const tag = this.tag(node);
		if (tag) {
			return tag;
		}
		const call = jsxCall(node);
		if (call?.type.type === "Identifier" && FRAGMENT.test(call.type.name)) {
			const [only, ...others] = call.props.properties;
			return only?.type === "Property" && others.length === 0 ? this.child(only.value) : [this.other(node)];
		}
		if (node.type === "ArrayExpression") {
			return node.elements.some((item) => item?.type === "SpreadElement") ? [this.other(node)] : node.elements.flatMap((item) => this.child(item));
		}
		if (node.type === "ConditionalExpression") {
			return [this.choice(node.test, this.child(node.consequent), this.child(node.alternate))];
		}
		if (node.type === "LogicalExpression" && node.operator === "&&") {
			const otherwise = isBoolean(node.left) ? [] : isPlain(node.left) ? [this.other(node.left)] : undefined;
			return otherwise ? [this.choice(node.left, this.child(node.right), otherwise)] : [this.other(node)];
		}
		return node.type === "TemplateLiteral" ? [{ code: `$escape(${this.code(node)})` }] : [this.other(node)];
	}

	private choice(test: Expression, yes: Piece[], no: Piece[]): Piece {
		return { code: `(${this.code(test)} ? ${joined(yes)} : ${joined(no)})` };
	}

	private other(node: Node): Piece {
		return { code: `$child(${this.code(node)})` };
	}
}

/** One expression, with the texts beside each other as one. */
function joined(pieces: Piece[]): string {
	const parts: string[] = [];
	let text = "";
	const flush = () => {
		if (text) {
			parts.push(JSON.stringify(text));
		}
		text = "";
	};
	for (const piece of pieces) {
		if ("text" in piece) {
			text += piece.text;
			continue;
		}
		flush();
		parts.push(piece.code);
	}
	flush();
	return parts.length > 0 ? parts.join(" + ") : '""';
}

function jsxCall(node: Node): { type: Expression; props: ObjectExpression } | undefined {
	const call = node as Expression;
	if (call.type !== "CallExpression" || call.callee.type !== "Identifier" || !JSX.test(call.callee.name)) {
		return undefined;
	}
	const [type, props] = call.arguments;
	return type && type.type !== "SpreadElement" && props?.type === "ObjectExpression" ? { type, props } : undefined;
}

function keyOf({ computed, key, kind }: Property): string | undefined {
	if (computed || kind !== "init") {
		return undefined;
	}
	return key.type === "Identifier" ? key.name : key.type === "Literal" ? String(key.value) : undefined;
}

function constant(node: Node): { value: unknown } | undefined {
	const expression = node as Expression;
	if (expression.type === "Literal" && !expression.regex && !expression.bigint) {
		return { value: expression.value };
	}
	const isNothing = expression.type === "UnaryExpression" && expression.operator === "void" && expression.argument.type === "Literal";
	return isNothing ? { value: undefined } : undefined;
}

function isBoolean(node: Expression): boolean {
	if (node.type === "LogicalExpression") {
		return node.operator !== "??" && isBoolean(node.left as Expression) && isBoolean(node.right);
	}
	return (node.type === "UnaryExpression" && node.operator === "!") || (node.type === "BinaryExpression" && COMPARES.has(node.operator));
}

/** Names and properties can be read twice. */
function isPlain(node: Node): boolean {
	const expression = node as Expression;
	if (expression.type === "ChainExpression") {
		return isPlain(expression.expression);
	}
	return expression.type === "Identifier" || (expression.type === "MemberExpression" && !expression.computed && isPlain(expression.object));
}

/** In the order of the source. `{ id }` and `import { t }` give the same place twice. */
function childrenOf(node: Node): Node[] {
	const values = Object.values(node).flat() as (Partial<Node> | undefined)[];
	return values.filter((value): value is Node => typeof value?.type === "string").sort((a, b) => a.start - b.start);
}
