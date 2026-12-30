import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { codeThemeStyles } from "./code-theme";
import type { ResolvedConfig } from "./config";
import { LAYERS, type ThemeStyle, sourceFiles } from "./files";
import { minifyCss } from "./minify-css";
import type { PageFile } from "./page-files";
import { displayPath } from "./paths";
import { DEV_STYLES, hashedName } from "./publish/names";
import { readyStyle } from "./ready-made";

const PRELUDE =
	/\s+|\/\*[\s\S]*?\*\/|@charset[^;]*;|@import\s*(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)"']*)\s*\)|"[^"]*"|'[^']*')[^;]*;/y;
const IMPORT_TARGET = /^@import\s*(?:url\(\s*)?["']?([^"')\s;]+)/;
const ADDRESS = /\/\*[\s\S]*?\*\/|url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/g;
/** Addresses on the site or the web, and data in the address itself. */
const ELSEWHERE = /^(?:[a-z][a-z\d+.-]*:|\/|#|$)/i;
const REMOTE = /^(?:https?:)?\/\//;

/** Comes after the layers of the theme, so a package needs no stronger selectors. */
const PACKAGE_LAYER = "pc.package";

export interface StyleFile {
	name: string;
	code: string;
}

/** The stylesheets of dev by name. An edit of the user's own styles leaves the large one alone. */
export type Sheets = Record<keyof typeof DEV_STYLES, string>;

export interface Styles {
	sheets: Sheets;
	/** Fonts and pictures next to the styles that use them, by path in the published site. */
	files: Map<string, Uint8Array<ArrayBuffer>>;
}

/** The styles for every page, and those of each of the given components. */
export async function buildStyleFiles(config: ResolvedConfig, alone: PageFile[]): Promise<{ shared: string; own: StyleFile[]; files: Styles["files"] }> {
	const names = new Set(alone.flatMap(({ parts }) => parts.map((part) => `${part}.css`)));
	const { themeStyles } = sourceFiles(config);
	const [shared, ...own] = await Promise.all([
		collect(config, names, small),
		...alone.map(async ({ name, parts }) => {
			const styles = themeStyles.filter(({ file }) => parts.includes(basename(file, ".css")));
			return { name: `${name}.css`, code: (await Promise.all(styles.map(small))).join("") };
		}),
	]);
	return { shared: [minifyCss(shared.start), ...shared.theme, minifyCss(shared.rest)].join(""), own, files: shared.files };
}

/** All styles, for dev. */
export async function buildStyles(config: ResolvedConfig): Promise<Styles> {
	const { start, theme, rest, files } = await collect(config, new Set(), async (style) => readyStyle(style.file) ?? layered(style));
	return { sheets: { theme: [start, ...theme].join("\n"), own: rest }, files };
}

interface Collected {
	/** The order of the layers, and what the user imports from the web. */
	start: string;
	/** The files of the theme. */
	theme: string[];
	/** The styles of packages, of code themes and of the user. */
	rest: string;
	files: Styles["files"];
}

/** Every style, except the given files of the theme. */
async function collect(config: ResolvedConfig, without: ReadonlySet<string>, readTheme: (style: ThemeStyle) => Promise<string>): Promise<Collected> {
	const { themeStyles, packageStyles, userStyles } = sourceFiles(config);
	const files: Styles["files"] = new Map();
	const read = (paths: string[]) =>
		Promise.all(paths.map(async (file) => hoistImports(withFiles(await Bun.file(file).text(), file, config.siteBase, files), file)));
	const [theme, packages, user, code] = await Promise.all([
		Promise.all(themeStyles.filter(({ file }) => !without.has(basename(file))).map(readTheme)),
		Promise.all(packageStyles.map(read)),
		read(userStyles),
		codeThemeStyles(config, packageStyles.length > 0 ? `${PACKAGE_LAYER}.config` : "pc.components"),
	]);
	const imports = [...packages.flat(), ...user].flatMap((style) => style.imports);
	const extended = packages.map((styles, i) => `@layer ${PACKAGE_LAYER}.p${i + 1} {\n${styles.map(({ css }) => css).join("\n")}\n}\n`);
	return {
		start: [`@layer ${LAYERS.map((layer) => `pc.${layer}`).join(", ")};`, ...imports].join("\n"),
		theme,
		rest: [...extended, code, ...user.map((style) => style.css)].join("\n"),
		files,
	};
}

/** A file of the theme as it is published. */
export async function small(style: ThemeStyle): Promise<string> {
	return readyStyle(style.file) ?? minifyCss(await layered(style));
}

async function layered({ layer, file }: ThemeStyle): Promise<string> {
	return `@layer pc.${layer} {\n${await Bun.file(file).text()}}\n`;
}

/** Publishes the files that `url()` names by their place next to the style file, and points to them there. */
function withFiles(css: string, file: string, base: string, files: Styles["files"]): string {
	return css.replace(ADDRESS, (match, double?: string, single?: string, bare?: string) => {
		const address = double ?? single ?? bare ?? "";
		if (ELSEWHERE.test(address) || match.startsWith("/*")) {
			return match;
		}
		const [, path = "", rest = ""] = /^([^?#]*)(.*)$/.exec(address) ?? [];
		const source = resolve(dirname(file), decodeURI(path));
		if (!existsSync(source)) {
			throw new Error(`${displayPath(file)}: there is no file ${address} next to it. For a file in your content folder, start with a slash: url("/${path.replace(/^[./]+/, "")}")`);
		}
		const content = new Uint8Array(readFileSync(source));
		const extension = extname(source);
		const name = hashedName(basename(source, extension).replace(/[^\w-]+/g, "-"), extension, content);
		files.set(name, content);
		return `url("${base}${name}${rest}")`;
	});
}

/** Browsers ignore an @import that follows other rules, so the ones at the top of a user file move to the top of the bundle. */
export function hoistImports(css: string, file: string): { imports: string[]; css: string } {
	const imports: string[] = [];
	let end = 0;
	PRELUDE.lastIndex = 0;
	for (let match = PRELUDE.exec(css); match; match = PRELUDE.exec(css)) {
		end = PRELUDE.lastIndex;
		const target = IMPORT_TARGET.exec(match[0])?.[1];
		if (!target) {
			continue;
		}
		if (!REMOTE.test(target)) {
			throw new Error(
				`${displayPath(file)}: cannot @import "${target}". Put the file in your components folder, where every .css file loads by itself, or list it under "styles" in pancakemd.config.ts.`,
			);
		}
		imports.push(match[0]);
	}
	return { imports, css: imports.length > 0 ? css.slice(end) : css };
}
