import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";
import type { ResolvedConfig } from "../config";
import { sourceFiles } from "../files";
import { PACKAGE } from "../package-dir";
import { nearest, renamed } from "../suggest";
import type { Diagnostic } from "../types";

/** A token, a class or an attribute of the theme. */
const NAME = /(?:--|\.|\bdata-|\b)pc-[a-z\d][\w-]*/g;
/** The start of a class that a component finishes, as in `pc-aside-${tone}`. An id starts like that too. */
const START = /(?<!\b(?:id|for|headers|aria-\w+)=\{`)\bpc-[\w-]+-(?=\$\{)/g;
const CODE = /\.(?:css|[jt]sx?)$/;
const COMMENT = /\/\*[\s\S]*?\*\//g;

/** The engine writes this one, and no style or component has it. */
const ENGINE = [".pc-task"];

interface Source {
	file: string;
	text: string;
}

/**
 * Names of the theme in the styles and scripts of the site that nothing has. CSS says nothing about those: after an
 * update the rule is there, and does nothing.
 */
export function unknownStyles(config: ResolvedConfig): Diagnostic[] {
	const styles = [...sourceFiles(config).userStyles].filter((file) => existsSync(file));
	const own = read([...new Set([...styles, ...codeIn(config.components)])]);
	if (!own.some(({ text }) => text.includes("pc-"))) {
		return [];
	}
	const theme = read([config.theme, join(PACKAGE, "src"), ...config.packages.map(({ components }) => components)].flatMap(codeIn));
	const known = new Set([...ENGINE, ...theme.flatMap(({ text }) => text.match(NAME) ?? []).flatMap((name) => (name.startsWith("pc-") ? [`.${name}`] : [name]))]);
	const starts = [...new Set(theme.flatMap(({ text }) => text.match(START) ?? []))];
	const made = madeBy(own);
	const isKnown = (name: string) => known.has(name) || made.has(name) || starts.some((start) => name.startsWith(`.${start}`));
	return own.flatMap(({ file, text }) =>
		withoutComments(text)
			.split("\n")
			.flatMap((line, index): Diagnostic[] => {
				const names = [...new Set(asked(line, file.endsWith(".css")))].filter((name) => !isKnown(name));
				return names.map((name) => problem(name, known, file, index + 1));
			}),
	);
}

/** The names that a line looks for: every one in CSS, and in code those in `var()` and in selectors. */
function asked(line: string, isCss: boolean): string[] {
	const names = line.match(NAME) ?? [];
	return names.filter((name) => {
		if (name.startsWith("pc-")) {
			return false;
		}
		return isCss || (name.startsWith("--") ? line.includes(`var(${name}`) : name.startsWith(".") || line.includes(`[${name}`));
	});
}

/** What the site adds itself: classes and attributes in its own components, and tokens that it both sets and uses. */
function madeBy(own: Source[]): Set<string> {
	const all = own.map(({ text }) => withoutComments(text)).join("\n");
	const used = new Set([...all.matchAll(/var\(\s*(--pc-[\w-]+)/g)].map(([, name]) => name as string));
	const set = [...all.matchAll(/(--pc-[\w-]+)["']?\s*:/g)].map(([, name]) => name as string).filter((name) => used.has(name));
	const code = own.filter(({ file }) => !file.endsWith(".css")).map(({ text }) => text).join("\n");
	const classes = (code.match(/(?<![.\w-])pc-[a-z\d][\w-]*/g) ?? []).map((name) => `.${name}`);
	const attributes = code.match(/(?<!\[)\bdata-pc-[a-z\d][\w-]*/g) ?? [];
	return new Set([...set, ...classes, ...attributes]);
}

function problem(name: string, known: Set<string>, file: string, line: number): Diagnostic {
	const start = /^.*?pc-/.exec(name)?.[0] ?? "";
	const like = [...known].filter((other) => other.startsWith(start));
	const meant = nearest(name.slice(start.length), like.map((other) => other.slice(start.length)));
	const close = meant && start + meant;
	const hint = close ? `Did you mean ${close}?` : "The default theme has no such name in this version, so this does nothing";
	return { level: "warning", code: "styles/unknown-name", message: `unknown ${name}`, file, line, hint, fix: renamed(name, close, like) };
}

/** Lines keep their numbers. */
function withoutComments(text: string): string {
	return text.replace(COMMENT, (comment) => comment.replace(/[^\n]/g, " "));
}

function codeIn(folder: string): string[] {
	if (!existsSync(folder)) {
		return [];
	}
	return readdirSync(folder, { recursive: true, encoding: "utf8" })
		.filter((file) => CODE.test(extname(file)) && !file.includes("node_modules"))
		.map((file) => join(folder, file));
}

function read(files: string[]): Source[] {
	return files.map((file) => ({ file, text: readFileSync(file, "utf8") }));
}
