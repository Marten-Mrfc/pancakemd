import { join, resolve } from "node:path";
import type { ResolvedConfig } from "./config";
import { type CodePalette, codeTheme } from "./native";
import { displayPath } from "./paths";

const TOKEN = /--pc-code-([a-z]+): light-dark\((#[0-9a-f]+), (#[0-9a-f]+)\)/g;

/** Stronger than `:root` in Code.css, which guides load in a later file. */
const TOKENS_ON = ":root:root";

/** Styles that put the editor themes from `code.light` and `code.dark` in the `--pc-code-*` tokens. Paper keeps the default. */
export async function codeThemeStyles({ code, root, theme }: ResolvedConfig, layer: string): Promise<string> {
	if (!code.light && !code.dark) {
		return "";
	}
	const own = await ownColors(theme);
	const light = code.light ? await palette(root, code.light) : own.light;
	const dark = code.dark ? await palette(root, code.dark) : own.dark;
	const names = Object.keys({ ...own.light.colors, ...light.colors, ...dark.colors });
	const value = (side: CodePalette, name: string) => side.colors[name] ?? "var(--pc-surface)";
	const tokens = names.map((name) => `\t--pc-code-${name}: light-dark(${value(light, name)}, ${value(dark, name)});`);
	const styles = [`${TOKENS_ON} {\n${tokens.join("\n")}\n}`];
	if (light.dark === dark.dark) {
		styles.push(...oneScheme(names, dark.dark));
	} else if (light.dark) {
		throw new Error(`"code.light" is a dark theme and "code.dark" is a light one. Swap them in pancakemd.config.ts.`);
	}
	return `@layer ${layer} {\n@media screen {\n${styles.join("\n")}\n}\n}\n`;
}

/** Coloured code within a sentence. */
const INLINE = ':not(pre) > code:not([class]):has(> [class^="pc-"])';
const ON_SHEET = ".pc-code::before, .pc-pre, .pc-code:not([data-titled], .pc-code-group .pc-code) > .pc-code-tools";

/**
 * Dark code on a light page, or the other way around. What lies on the sheet follows the sheet, and the name and buttons
 * above it follow the page, as the tokens do. Registered properties do that, because they get their value where they are set.
 */
function oneScheme(names: string[], dark: boolean): string[] {
	const registered = names.map((name) => `@property --pc-code-${name} { syntax: "<color>"; inherits: true; initial-value: #808080; }`);
	return [
		...registered,
		`${ON_SHEET}, ${INLINE} { color-scheme: ${dark ? "dark" : "light"}; }`,
		`${INLINE} { background: var(--pc-code-bg); color: var(--pc-code-text); }`,
	];
}

async function palette(root: string, name: string): Promise<CodePalette> {
	if (!name.endsWith(".json")) {
		return codeTheme(name);
	}
	const path = resolve(root, name);
	const file = Bun.file(path);
	if (!(await file.exists())) {
		throw new Error(`Code theme ${displayPath(path)} does not exist. Check "code" in your pancakemd config.`);
	}
	return codeTheme(name, JSON.stringify(Bun.JSONC.parse(await file.text())));
}

/** PancakeMD's own colours, for the side that has no theme. */
async function ownColors(theme: string): Promise<{ light: CodePalette; dark: CodePalette }> {
	const css = await Bun.file(join(theme, "Code.css")).text();
	const found = [...css.matchAll(TOKEN)];
	const side = (index: 2 | 3) => Object.fromEntries(found.map((match) => [match[1] ?? "", match[index] ?? ""]));
	return { light: { dark: false, colors: side(2) }, dark: { dark: true, colors: side(3) } };
}
