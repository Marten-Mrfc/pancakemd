import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

/** How far names are followed: a list can come from a function that takes it from another file. */
const DEPTH = 12;
const ENDS = ["", ".ts", ".js", ".mjs", ".mts", ".cjs", ".json", "/index.ts", "/index.js"];

/**
 * Reads lists, objects and texts in settings that are a program, without running it. Names, calls and imports are
 * followed as far as they lead to such a value. What has to be computed is undefined.
 */
export class Literals {
	private at = 0;
	private readonly code: string;

	constructor(
		private readonly file: string,
		private readonly depth = 0,
	) {
		this.code = readFileSync(file, "utf8");
	}

	/** Every value of a property with this name, in the order of the file. */
	*properties(name: string): Generator<unknown> {
		for (const match of this.code.matchAll(new RegExp(`(?<![\\w.$'"/-])${name}\\s*(?=[:,}])(:?)`, "g"))) {
			const value = match[1] ? this.read(match.index + match[0].length) : this.named(name);
			if (value !== undefined) {
				yield value;
			}
		}
	}

	/** What the file exports by default. */
	main(): unknown {
		const start = /(?:^|\n)\s*(?:export\s+default|module\.exports\s*=)\s*/.exec(this.code);
		return start ? this.read(start.index + start[0].length) : undefined;
	}

	/** The value behind a name: a variable, what a function returns, or something from another file. */
	named(name: string): unknown {
		if (this.depth > DEPTH || !/^[\w$]+$/.test(name)) {
			return undefined;
		}
		const variable = new RegExp(`(?:const|let|var)\\s+${name.replaceAll("$", "\\$")}\\s*(?::[^=]+)?=\\s*`).exec(this.code);
		if (variable) {
			return this.inside().read(variable.index + variable[0].length);
		}
		const made = new RegExp(`function\\s+${name.replaceAll("$", "\\$")}\\s*\\([^)]*\\)[^{]*\\{[\\s\\S]*?\\n\\s*return\\s+`).exec(this.code);
		if (made) {
			return this.inside().read(made.index + made[0].length);
		}
		return this.imported(name);
	}

	private inside(): Literals {
		return new Literals(this.file, this.depth + 1);
	}

	private imported(name: string): unknown {
		for (const [, names = "", from = ""] of this.code.matchAll(/^import\s+([^;'"]+?)\s+from\s+['"](\.[^'"]+)['"]/gm)) {
			const [, own, list = ""] = /^([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?$/.exec(names.trim()) ?? [];
			const part = list.split(",").map((entry) => entry.trim().split(/\s+as\s+/)).find((entry) => entry.at(-1) === name)?.[0];
			const file = ENDS.map((end) => join(dirname(this.file), `${from}${end}`)).find((path) => existsSync(path) && statSync(path).isFile());
			if (!file || (own !== name && !part)) {
				continue;
			}
			const other = new Literals(file, this.depth + 1);
			return file.endsWith(".json") ? other.read(0) : own === name ? other.main() : other.named(part ?? name);
		}
		return undefined;
	}

	/** Reads the value that starts here, and nothing when more is done with it. */
	read(at: number): unknown {
		this.at = at;
		return this.value();
	}

	private value(): unknown {
		this.space();
		const value = this.first();
		this.space();
		const rest = this.at;
		this.skip();
		const after = this.code.slice(rest, this.at).trim();
		return after === "" || /^(?:as|satisfies)\s/.test(after) ? value : undefined;
	}

	private first(): unknown {
		const char = this.code[this.at] ?? "";
		if (char === "[") {
			return this.list();
		}
		if (char === "{") {
			return this.object();
		}
		if (char === '"' || char === "'" || char === "`") {
			return this.text();
		}
		if (char === "(") {
			this.at++;
			const value = this.value();
			this.at++;
			return value;
		}
		const word = /^(?:await\s+)?([\w$.-]+)/.exec(this.code.slice(this.at, this.at + 200));
		if (!word?.[1]) {
			return undefined;
		}
		this.at += word[0].length;
		const name = word[1];
		if (this.code[this.at] !== "(") {
			return name === "true" ? true : name === "false" ? false : /^-?[\d.]+$/.test(name) ? Number(name) : this.named(name);
		}
		this.at++;
		this.space();
		const given = this.code[this.at] === ")" ? undefined : this.value();
		while (this.code[this.at] === ",") {
			this.at++;
			this.skip();
		}
		this.at++;
		return typeof given === "object" ? given : this.named(name);
	}

	private list(): unknown[] {
		const items: unknown[] = [];
		this.at++;
		while (this.more("]")) {
			const isSpread = this.spread();
			const value = this.value();
			items.push(...(isSpread ? (Array.isArray(value) ? value : []) : value === undefined ? [] : [value]));
			this.comma();
		}
		return items;
	}

	private object(): Record<string, unknown> {
		const found: Record<string, unknown> = {};
		this.at++;
		while (this.more("}")) {
			if (this.spread()) {
				Object.assign(found, this.value());
				this.comma();
				continue;
			}
			const isText = /["'`]/.test(this.code[this.at] ?? "");
			const word = isText ? undefined : /^[\w$-]+/.exec(this.code.slice(this.at, this.at + 200))?.[0];
			this.at += word?.length ?? 0;
			const key = isText ? this.text() : word;
			this.space();
			if (this.code[this.at] === ":") {
				this.at++;
				const value = this.value();
				if (key !== undefined && value !== undefined) {
					found[key] = value;
				}
			} else if (word && /[,}]/.test(this.code[this.at] ?? "")) {
				found[word] = this.named(word);
			} else {
				this.skip();
			}
			this.comma();
		}
		return found;
	}

	private text(): string | undefined {
		const quote = this.code[this.at];
		let value = "";
		let isWhole = true;
		for (this.at++; this.at < this.code.length && this.code[this.at] !== quote; this.at++) {
			if (this.code[this.at] === "\\") {
				this.at++;
				const char = this.code[this.at] ?? "";
				value += char === "n" ? "\n" : char === "\n" ? "" : char;
				continue;
			}
			isWhole &&= quote !== "`" || !this.code.startsWith("${", this.at);
			value += this.code[this.at];
		}
		this.at++;
		return isWhole ? value : undefined;
	}

	private more(end: string): boolean {
		this.space();
		if (this.at < this.code.length && this.code[this.at] !== end) {
			return true;
		}
		this.at++;
		return false;
	}

	private spread(): boolean {
		const isSpread = this.code.startsWith("...", this.at);
		this.at += isSpread ? 3 : 0;
		return isSpread;
	}

	/** Goes past a comma, and past anything that is not understood, so that reading always gets further. */
	private comma(): void {
		this.space();
		if (this.code[this.at] === "," || /[);]/.test(this.code[this.at] ?? "")) {
			this.at++;
		}
	}

	private space(): void {
		const blank = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y;
		blank.lastIndex = this.at;
		blank.test(this.code);
		this.at = Math.max(this.at, blank.lastIndex);
	}

	/** Goes to the end of an expression. */
	private skip(): void {
		let depth = 0;
		while (this.at < this.code.length) {
			this.space();
			const char = this.code[this.at] ?? "";
			if (depth === 0 && (/[,;)\]}]/.test(char) || /^(?:export|const|let|var|function|import)\s/.test(this.code.slice(this.at, this.at + 9)))) {
				return;
			}
			if (/["'`]/.test(char)) {
				this.text();
				continue;
			}
			depth += /[([{]/.test(char) ? 1 : /[)\]}]/.test(char) ? -1 : 0;
			this.at++;
		}
	}
}
