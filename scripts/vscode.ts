import { readFileSync } from "node:fs";
import { join } from "node:path";

/** VS Code's own tokenizer, for what must come out the same in PancakeMD. It is only used when grammars are compiled. */

export interface Source {
	names: string[];
	scope: string;
	injectTo: string[];
	grammar: unknown;
}

export interface Theme {
	type?: string;
	colors?: Record<string, string>;
	tokenColors?: Setting[];
	settings?: Setting[];
}

interface Setting {
	scope?: string | string[];
	settings: { foreground?: string; background?: string; fontStyle?: string };
}

/** A piece of a line in one colour: its length, the colour, and 1 for bold plus 2 for italic. */
export type Piece = [length: number, color: string, font: number];

interface Stack {
	depth: number;
}

interface Grammar {
	tokenizeLine(line: string, stack: Stack | null, limit?: number): Scopes;
	tokenizeLine2(line: string, stack: Stack | null, limit?: number): { tokens: Uint32Array; ruleStack: Stack };
}

interface Scopes {
	tokens: { startIndex: number; endIndex: number; scopes: string[] }[];
	ruleStack: Stack;
}

interface Registry {
	setTheme(theme: { settings: Setting[] }): void;
	getColorMap(): string[];
	loadGrammar(scope: string): Promise<Grammar | null>;
}

const FOREGROUND = 15;
const FONT = 11;

export class Tokenizer {
	private readonly grammars = new Map<string, Promise<Grammar | null>>();

	private constructor(
		private readonly registry: Registry,
		private readonly sources: Source[],
	) {}

	/** `packages` is the folder that has `vscode-textmate` and `vscode-oniguruma`. */
	static async load(packages: string, sources: Source[]): Promise<Tokenizer> {
		const textmate = await import(join(packages, "vscode-textmate"));
		const oniguruma = await import(join(packages, "vscode-oniguruma"));
		const wasm = readFileSync(join(packages, "vscode-oniguruma/release/onig.wasm"));
		await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
		const byScope = new Map(sources.map((source) => [source.scope, source.grammar]));
		const registry: Registry = new textmate.Registry({
			onigLib: Promise.resolve({
				createOnigScanner: (patterns: string[]) => new oniguruma.OnigScanner(patterns),
				createOnigString: (text: string) => new oniguruma.OnigString(text),
			}),
			loadGrammar: async (scope: string) => byScope.get(scope) ?? null,
			getInjections: (scope: string) => {
				const parts = scope.split(".");
				const above = parts.map((_, i) => parts.slice(0, i + 1).join("."));
				return above.flatMap((name) => sources.filter((source) => source.injectTo.includes(name)).map((source) => source.scope));
			},
		});
		return new Tokenizer(registry, sources);
	}

	use(theme: Theme): void {
		const { foreground, background } = base(theme);
		const settings = theme.tokenColors ?? theme.settings ?? [];
		this.registry.setTheme({ settings: [{ settings: { foreground, background } }, ...settings.filter((entry) => entry.scope)] });
	}

	private grammar(lang: string): Promise<Grammar | null> {
		const scope = this.sources.find((source) => source.names.includes(lang))?.scope ?? "";
		const known = this.grammars.get(scope) ?? this.registry.loadGrammar(scope);
		this.grammars.set(scope, known);
		return known;
	}

	/** The colours of each line, for the theme in use. */
	async colors(code: string, lang: string): Promise<Piece[][]> {
		const grammar = await this.grammar(lang);
		const map = this.registry.getColorMap();
		let stack: Stack | null = null;
		return code.split("\n").map((line) => {
			const { tokens, ruleStack } = grammar?.tokenizeLine2(line, stack, 0) ?? { tokens: new Uint32Array(), ruleStack: null };
			stack = ruleStack;
			const pieces: Piece[] = [];
			for (let i = 0; i < tokens.length; i += 2) {
				const [start = 0, look = 0, end = line.length] = tokens.subarray(i, i + 3);
				const color = map[(look >>> FOREGROUND) & 0x1ff]?.toLowerCase() ?? "";
				const font = (look >>> (FONT + 1)) & 1 | ((look >>> FONT) & 1) << 1;
				const last = pieces.at(-1);
				if (last && last[1] === color && last[2] === font) {
					last[0] += end - start;
				} else if (end > start) {
					pieces.push([end - start, color, font]);
				}
			}
			return pieces;
		});
	}

	/** The scopes around every letter of each line, from the outside in. */
	async scopes(code: string, lang: string): Promise<string[][]> {
		const grammar = await this.grammar(lang);
		let stack: Stack | null = null;
		return code.split("\n").map((line) => {
			const result = grammar?.tokenizeLine(line, stack, 0);
			stack = result?.ruleStack ?? null;
			return [...line].map((_, i) => result?.tokens.find((token) => i < token.endIndex)?.scopes.join(" ") ?? "");
		});
	}
}

/** The colours of code without any, and behind it. */
export function base(theme: Theme): { foreground: string; background: string } {
	const plain = (theme.tokenColors ?? theme.settings ?? []).find((entry) => !entry.scope)?.settings;
	const [foreground, background] = theme.type === "light" ? ["#333333", "#fffffe"] : ["#bbbbbb", "#1e1e1e"];
	const { colors = {} } = theme;
	return {
		foreground: colors["editor.foreground"] ?? colors["foreground"] ?? plain?.foreground ?? foreground,
		background: colors["editor.background"] ?? plain?.background ?? background,
	};
}
