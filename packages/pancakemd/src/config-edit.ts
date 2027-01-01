import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { configFile } from "./config";
import type { UserConfig } from "./types";

interface Property {
	name: string;
	/** Where its value is in the text. */
	from: number;
	to: number;
}

interface Literal {
	/** Right after the brace that opens it, and at the brace that closes it. */
	from: number;
	to: number;
	properties: Property[];
}

/** Where the config is an object in the file itself. A config that a function makes has no such place. */
const START = /(?:export\s+default\s+(?:defineConfig\s*\(\s*)?|module\.exports\s*=\s*)\{/;
const TEXT_OR_COMMENT = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/y;
const NAME = /^\s*(?:"([^"]+)"|'([^']+)'|([\w$]+))\s*:/;

/** Finds the options in the text of a config. Undefined when it is not written as one object. */
export function readLiteral(text: string, isJson: boolean): Literal | undefined {
	const start = isJson ? /^\s*\{/.exec(text) : START.exec(text);
	if (!start) {
		return undefined;
	}
	const from = start.index + start[0].length;
	const properties: Property[] = [];
	let depth = 0;
	let begin = from;
	/** The text with the comments and the insides of texts as spaces, so that only code is left to look at. */
	let code = "";
	const close = (end: number) => {
		const shown = code.slice(begin - from);
		const name = NAME.exec(nameIn(text, shown, begin));
		if (name) {
			const value = begin + shown.indexOf(":") + 1;
			const isText = shown.slice(0, shown.indexOf(":")).trim() !== "";
			isText && properties.push({ name: (name[1] ?? name[2] ?? name[3]) as string, from: value + (/^\s*/.exec(text.slice(value))?.[0].length ?? 0), to: begin + shown.trimEnd().length });
		}
		begin = end + 1;
	};
	for (let at = from; at < text.length; at++) {
		TEXT_OR_COMMENT.lastIndex = at;
		const skipped = TEXT_OR_COMMENT.exec(text)?.[0];
		if (skipped) {
			code += skipped.startsWith("/") ? " ".repeat(skipped.length) : "_".repeat(skipped.length);
			at += skipped.length - 1;
			continue;
		}
		const char = text[at] as string;
		code += char;
		if ("{[(".includes(char)) {
			depth++;
		} else if (char === "}" && depth === 0) {
			code = code.slice(0, -1);
			close(at);
			return { from, to: at, properties };
		} else if ("}])".includes(char)) {
			depth--;
		} else if (char === "," && depth === 0) {
			code = `${code.slice(0, -1)} `;
			close(at);
		}
	}
	return undefined;
}

/** The start of an option as it was written, without comments before it. */
function nameIn(text: string, shown: string, begin: number): string {
	const first = shown.search(/\S/);
	return first < 0 ? "" : text.slice(begin + first, begin + shown.length);
}

/** Puts an option in the text, or gives it another value. Undefined when it is not clear where. */
export function withOption(text: string, name: string, value: string, isJson = false): string | undefined {
	const literal = readLiteral(text, isJson);
	if (!literal) {
		return undefined;
	}
	const old = literal.properties.find((property) => property.name === name);
	if (old) {
		return text.slice(0, old.from) + value + text.slice(old.to);
	}
	const written = `${isJson ? JSON.stringify(name) : name}: ${value}`;
	const inside = text.slice(literal.from, literal.to);
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const last = literal.properties.at(-1);
	if (!last) {
		return inside.trim() ? undefined : `${text.slice(0, literal.from)}${newline}\t${written}${isJson ? "" : ","}${newline}${text.slice(literal.to)}`;
	}
	const rest = text.slice(last.to, literal.to);
	const hasComma = /^\s*,/.test(rest);
	const end = last.to + (hasComma ? rest.indexOf(",") + 1 : 0);
	const isOneLine = !inside.includes("\n");
	const line = text.slice(text.lastIndexOf("\n", literal.to) + 1, literal.to);
	const indent = /\n([ \t]+)\S/.exec(inside)?.[1] ?? `${/^\s*/.exec(line)?.[0]}\t`;
	const comment = /^[ \t]*(?:\/\/[^\n]*|\/\*[^\n]*?\*\/)/.exec(text.slice(end))?.[0].length ?? 0;
	const before = `${text.slice(0, last.to)}${hasComma ? text.slice(last.to, end) : ","}`;
	if (isOneLine) {
		return `${before} ${written}${text.slice(end)}`;
	}
	return `${before}${text.slice(end, end + comment)}${newline}${indent}${written}${isJson ? "" : ","}${text.slice(end + comment)}`;
}

export interface ConfigChange {
	file: string;
	/** The config did not exist before. */
	isNew: boolean;
}

/**
 * Sets options in the config of a site, and makes the config when there is none. Reads it again after that: when
 * anything else became different, the file gets its old text back. Undefined when the writer has to do it.
 */
export async function setOptions(root: string, options: Partial<UserConfig>): Promise<ConfigChange | undefined> {
	const existing = configFile(root);
	const file = existing ?? join(root, "pancakemd.config.ts");
	const entries = Object.entries(options);
	if (!existing) {
		const lines = entries.map(([name, value]) => `\t${name}: ${code(value)},\n`);
		writeFileSync(file, `import { defineConfig } from "pancakemd";\n\nexport default defineConfig({\n${lines.join("")}});\n`, { flag: "wx" });
		return { file, isNew: true };
	}
	const isJson = file.endsWith(".json");
	const written = readFileSync(file, "utf8");
	let text: string | undefined = written;
	for (const [name, value] of entries) {
		text = text && withOption(text, name, isJson ? JSON.stringify(value) : code(value), isJson);
	}
	if (!text) {
		return undefined;
	}
	const before = await read(file);
	writeFileSync(file, text);
	const after = await read(file).catch(() => undefined);
	if (!after || !Bun.deepEquals(plain({ ...before, ...options }), plain(after))) {
		writeFileSync(file, written);
		return undefined;
	}
	return { file, isNew: false };
}

/** What a config says, without functions, which are never equal to themselves after reading a file again. */
const plain = (config: object) => JSON.parse(JSON.stringify(config)) as unknown;

let reads = 0;

/** What the config of the site itself says, without that of packages. */
export async function ownConfig(root: string): Promise<UserConfig> {
	const file = configFile(root);
	return file ? ((await read(file)) as UserConfig) : {};
}

async function read(file: string): Promise<object> {
	return file.endsWith(".json") ? JSON.parse(readFileSync(file, "utf8")) : (await import(`${file}?edit=${reads++}`)).default;
}

/** A value as people write it in a config: names without quotes where they can. */
export function code(value: unknown): string {
	if (Array.isArray(value)) {
		return `[${value.map(code).join(", ")}]`;
	}
	if (typeof value === "object" && value !== null) {
		const inside = Object.entries(value).map(([name, item]) => `${/^[a-z_$][\w$]*$/i.test(name) ? name : JSON.stringify(name)}: ${code(item)}`);
		return inside.length > 0 ? `{ ${inside.join(", ")} }` : "{}";
	}
	return JSON.stringify(value);
}
