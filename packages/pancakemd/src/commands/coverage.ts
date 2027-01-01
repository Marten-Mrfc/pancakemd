import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { ResolvedConfig } from "../config";
import type { LoadedEdition } from "../editions";
import { displayPath } from "../paths";
import { nearest } from "../suggest";
import type { CoverageSource, Diagnostic, Page } from "../types";

const MARKDOWN = /\.(md|mdx|markdown)$/i;
const SCRIPT = /\.[cm]?[jt]sx?$/;

/** What other languages let others use, by the ending of the file. */
const PUBLIC: Record<string, RegExp> = {
	py: /^(?:async )?(?:def|class) ([A-Za-z]\w*)/gm,
	rs: /^pub (?:async |unsafe |const )*(?:fn|struct|enum|trait|type|const|static|union|macro) ([A-Za-z]\w*)/gm,
	go: /^(?:func|type|var|const) ([A-Z]\w*)/gm,
	rb: /^\s*(?:class|module) ([A-Z]\w*)/gm,
	java: /^\s*public (?:static |final |abstract |sealed )*(?:class|interface|enum|record) (\w+)/gm,
	cs: /^\s*public (?:static |sealed |abstract |partial |readonly )*(?:class|interface|enum|record|struct) (\w+)/gm,
};

interface Name {
	name: string;
	/** Absolute path. */
	file: string;
	line: number;
	column: number;
}

export interface Coverage {
	problems: Diagnostic[];
	/** Such as "38 of 40 names in your code are explained". */
	note: string;
}

/** Names that users of the code can use, and that no page has. */
export function coverage(config: ResolvedConfig, editions: LoadedEdition[]): Coverage {
	if (config.covers.length === 0) {
		throw new Error('--coverage needs to know which code your docs explain. Add covers: "../src/index.ts" to your config, with the path from there');
	}
	const names = new Map<string, Name>();
	const problems: Diagnostic[] = [];
	for (const source of config.covers) {
		const { files, match, types = false }: CoverageSource = typeof source === "string" ? { files: source } : source;
		const found = filesOf(files, config.root);
		if (found.length === 0) {
			problems.push({ level: "warning", code: "code/missing-file", message: `covers names ${files}, which does not exist`, file: config.file, near: files });
		}
		for (const name of found.flatMap((file) => namesIn(file, match, types))) {
			names.set(name.name, names.get(name.name) ?? name);
		}
	}
	const known = mentioned(config, editions, new Set([...names.values()].map(({ file }) => file)));
	const missing = [...names.values()].filter(({ name }) => !known(name));
	return {
		problems: [
			...problems,
			...goneNames(config, editions),
			...missing.map(({ name, file, line, column }): Diagnostic => ({
				level: "warning",
				code: "code/undocumented",
				message: `no page mentions ${name}`,
				file,
				line,
				column,
				hint: SCRIPT.test(file) ? "Explain it, or write @internal in the comment above it" : "Explain it, or write internal in a comment on the line above it",
			})),
		],
		note: `${names.size - missing.length} of ${names.size} names in your code are in your docs`,
	};
}

interface Entry {
	/** What an example imports it as, such as "lamps" or "lamps/react". */
	path: string;
	names: Set<string>;
}

/** Entries of packages that the config covers. One whose names are not all known is left out. */
function entriesOf({ covers, root }: ResolvedConfig): Entry[] {
	const files = covers.flatMap((source) => (typeof source === "string" ? filesOf(source, root) : source.match === undefined ? filesOf(source.files, root) : [])).filter((file) => SCRIPT.test(file));
	return [...pythonEntries(covers, root), ...files.flatMap((file) => {
		const path = importPath(file);
		const names = path === undefined ? undefined : everyExport(file, new Set());
		return path !== undefined && names && names.size > 0 ? [{ path, names }] : [];
	})];
}

/** Every module of the Python packages that the config covers. The folders with an __init__.py are its name. */
function pythonEntries(covers: ResolvedConfig["covers"], root: string): Entry[] {
	const files = covers.flatMap((source) => filesOf(typeof source === "string" ? source : source.files, root)).filter((file) => file.endsWith(".py"));
	const tops = new Set(files.map((file) => topPackage(file)).filter((folder) => folder !== undefined));
	return [...tops].flatMap((top) =>
		[...new Bun.Glob("**/*.py").scanSync({ cwd: top })].flatMap((file) => {
			const names = pythonNames(join(top, file));
			const path = [basename(top), ...file.replace(/(?:^|[\\/])__init__\.py$|\.py$/, "").split(/[\\/]/)].filter(Boolean).join(".");
			return names ? [{ path, names }] : [];
		}),
	);
}

function topPackage(file: string): string | undefined {
	let folder = dirname(file);
	while (existsSync(join(folder, "..", "__init__.py"))) {
		folder = dirname(folder);
	}
	return existsSync(join(folder, "__init__.py")) ? folder : undefined;
}

/** Everything a module has at its top, also below an `if` or `try`. Undefined when some of it comes from somewhere we cannot see. */
function pythonNames(file: string, seen = new Set<string>()): Set<string> | undefined {
	if (seen.has(file)) {
		return new Set();
	}
	seen.add(file);
	const written = readFileSync(file, "utf8");
	const text = written.replace(/("""|''')[\s\S]*?\1/g, '""').replace(/#.*/g, "");
	const looksUp = /^def __getattr__/m.test(text);
	if (!looksUp && /\bglobals\(\)|\bsys\.modules\b/.test(text)) {
		return undefined;
	}
	// A module that looks names up while it runs has them as texts.
	const names = new Set<string>(looksUp ? [...written.matchAll(/(["'])(\w+)\1/g)].map(([, , name = ""]) => name) : []);
	for (const [, from = ""] of text.matchAll(/^[ \t]*from\s+(\S+)\s+import\s+\*/gm)) {
		const origin = pythonModule(file, from);
		const inside = origin && pythonNames(origin, seen);
		if (!inside) {
			return undefined;
		}
		[...inside].forEach((name) => names.add(name));
	}
	const add = (list: string) => list.split(",").forEach((part) => names.add(part.trim().split(/\s+/).at(-1) ?? ""));
	for (const [, name = ""] of text.matchAll(/^[ \t]*(?:async\s+)?(?:def|class)\s+(\w+)/gm)) {
		names.add(name);
	}
	for (const [, list = ""] of text.matchAll(/^[ \t]*((?:\w+\s*(?:,|=(?!=))\s*)*\w+)\s*(?::[^=\n]+)?=(?!=)/gm)) {
		list.split(/[,=]/).forEach((name) => names.add(name.trim()));
	}
	for (const [, name = ""] of text.matchAll(/^[ \t]*(?:type\s+)?(\w+)\s*(?::|=)/gm)) {
		names.add(name);
	}
	for (const [, many, one] of text.matchAll(/^[ \t]*from\s+\S+\s+import\s+(?:\(([^)]*)\)|([^\n(]+))/gm)) {
		add(many ?? one ?? "");
	}
	for (const [, list = ""] of text.matchAll(/^[ \t]*import\s+([\w., \t]+)/gm)) {
		list.split(",").forEach((part) => names.add((part.trim().split(/\s+as\s+/).at(-1) ?? "").split(".")[0] ?? ""));
	}
	const inside = basename(file) === "__init__.py" ? readdirSync(dirname(file), { withFileTypes: true }) : [];
	inside.forEach(({ name }) => names.add(name.replace(/\.\w+$/, "")));
	return names;
}

const stem = (file: string) => file.replace(/^.*[\\/]/, "").replace(/(?:\.d)?\.[cm]?[jt]sx?$/, "");

/** How users import a source file, from the package.json above it. The built file has the same name there. */
function importPath(file: string): string | undefined {
	let folder = dirname(file);
	while (!existsSync(join(folder, "package.json"))) {
		if (folder === dirname(folder)) {
			return undefined;
		}
		folder = dirname(folder);
	}
	const { name, exports = {}, types, module, main = "index.js" } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name?: string; exports?: unknown; types?: string; module?: string; main?: string };
	if (!name) {
		return undefined;
	}
	const isMap = typeof exports === "object" && exports !== null && Object.keys(exports).some((key) => key.startsWith("."));
	const entries: [string, unknown][] = isMap ? Object.entries(exports as object) : [[".", typeof exports === "string" ? exports : [exports, types, module, main]]];
	const own = entries.filter(([key, target]) => !key.includes("*") && targets(target).some((to) => stem(to) === stem(file)));
	const beside = own.filter(([, target]) => targets(target).some((to) => sameEnd(to, file)));
	const isTop = relative(folder, file).split(/[\\/]/).length <= 2;
	const [only] = own.length === 1 ? own : isTop ? own.filter(([key]) => key === ".") : beside;
	return only && name + only[0].slice(1);
}

function targets(value: unknown): string[] {
	return typeof value === "string" ? [value] : typeof value === "object" && value !== null ? Object.values(value).flatMap(targets) : [];
}

/** Whether the folder has the same name too, as in dist/react/index.js and src/react/index.ts. */
function sameEnd(built: string, file: string): boolean {
	return dirname(built).split("/").pop() === dirname(file).split(/[\\/]/).pop();
}

/** Every name that a module exports, also types and what is internal. Undefined when one comes from somewhere we cannot see. */
function everyExport(file: string, seen: Set<string>): Set<string> | undefined {
	if (seen.has(file)) {
		return new Set();
	}
	seen.add(file);
	const text = readFileSync(file, "utf8");
	if (/^(?:export\s*=|module\.exports\b|exports\.|declare\s+module\b|export\s+(?:const|let|var)\s*[{[])/m.test(text)) {
		return undefined;
	}
	const names = new Set([...text.matchAll(DECLARED)].map(([, , name = ""]) => name));
	for (const [, , list = ""] of text.matchAll(LISTED)) {
		for (const part of list.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "").split(",")) {
			names.add(part.trim().split(/\s+/).at(-1) ?? "");
		}
	}
	for (const [, as, from = ""] of text.matchAll(ALL)) {
		const origin = as ? undefined : moduleAt(file, from);
		const inside = as ? [as] : origin && everyExport(origin, seen);
		if (!inside) {
			return undefined;
		}
		[...inside].forEach((name) => names.add(name));
	}
	return names;
}

const IMPORT = /^[ \t>]*(?:import|export)\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^{}]*)\}\s*from\s*(["'])([^"'\n]+)\2/gm;
const IMPORT_ALL = /^[ \t>]*import\s+(?:type\s+)?\*\s*as\s+([\w$]+)\s+from\s*(["'])([^"'\n]+)\2/gm;
const PYTHON = /^([ \t>]*(?:>>>\s*)?from\s+([\w.]+)\s+import\s+)(?:\(([^)]*)\)|([^\n(#;]+))/gm;
const PYTHON_ALL = /^[ \t>]*(?:>>>\s*)?import\s+(\w+)(?:\s+as\s+(\w+))?[ \t]*$/gm;
const IN_CODE = /^[ \t>]*(`{3,}|~{3,})[ \t]*(?:[cm]?[jt]sx?|javascript|typescript|vue|svelte|astro|py|python3?|pycon)\b[^\n]*\n([\s\S]*?)^[ \t>]*\1/gm;

interface Used {
	name: string;
	/** What it is imported from. */
	from: string;
	/** Where the name stands in the code. */
	at: number;
}

/** Names that some code takes from other modules. Lines that are shown as removed do not count. */
function namesUsed(code: string): Used[] {
	const listed = [...code.matchAll(IMPORT)].flatMap(({ 0: whole, 1: list = "", 3: from = "", index }) => {
		const names = list.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, blank);
		return [...names.matchAll(/(?<=(?:^|,)[\s>]*(?:type\s+)?)(?!type\s+[\w$])[\w$]+/g)].map(({ 0: name, index: at }) => ({ name, from, at: index + whole.indexOf("{") + 1 + at }));
	});
	const python = [...code.matchAll(PYTHON)].flatMap(({ 1: start = "", 2: from = "", 3: many, 4: one = "", index }) => {
		const names = (many ?? one).replace(/#.*/g, blank);
		return [...names.matchAll(/(?<=(?:^|,)[\s>.]*)[A-Za-z_]\w*/g)].map(({ 0: name, index: at }) => ({ name, from, at: index + start.length + Number(many !== undefined) + at }));
	});
	const spaces = [
		...[...code.matchAll(IMPORT_ALL)].map(([, as = "", , from = ""]) => [as, from] as const),
		...[...code.matchAll(PYTHON_ALL)].map(([, from = "", as = from]) => [as, from] as const),
	];
	const members = spaces.flatMap(([as, from]) =>
		[...code.matchAll(new RegExp(`(?<![\\w$.'"\`/-]|(?:\\/\\/|#).*)${RegExp.escape(as)}\\.([A-Za-z_$][\\w$]*)`, "g"))].map(({ 0: whole, 1: name = "", index }) => ({ name, from, at: index + whole.length - name.length })),
	);
	const lineOf = (at: number) => code.slice(code.lastIndexOf("\n", at - 1) + 1, (code.indexOf("\n", at) + 1 || code.length + 1) - 1);
	return [...listed, ...python, ...members].filter(({ name, at }) => name !== "default" && !/\[!code\s*--|^[ \t>]*-/.test(lineOf(at)));
}

const blank = (text: string) => " ".repeat(text.length);

/** Pages that show how things were. */
const ABOUT_OLD = /(?:^|[\\/._-])(?:changelog|changes|releases?|migrat\w*|upgrad\w*)(?=[\\/._-])/i;

/** Examples that use a name which the package does not have any more, or never had. */
function goneNames(config: ResolvedConfig, editions: LoadedEdition[]): Diagnostic[] {
	const entries = new Map(entriesOf(config).map(({ path, names }) => [path, names]));
	if (entries.size === 0) {
		return [];
	}
	return editions.filter(({ checkout }) => !checkout).flatMap(({ engine, config: own, folder }) => {
		const pages = engine.pages().map((json) => JSON.parse(json) as Page).filter(({ fallback, origin, blog }) => !fallback && !origin && !blog).filter(({ source }) => !ABOUT_OLD.test(source));
		return pages.flatMap(({ source }) => {
			const text = readFileSync(resolve(own.content, source), "utf8");
			return [...text.matchAll(IN_CODE)].flatMap(({ 0: whole, 2: code = "", index }) => {
				const start = index + whole.indexOf("\n") + 1;
				const gone = namesUsed(code).filter(({ name, from }) => entries.get(from)?.has(name) === false);
				return gone.map(({ name, from, at }): Diagnostic => {
					const before = text.slice(0, start + at);
					const close = nearest(name, entries.get(from) ?? []);
					return {
						level: "warning",
						code: "code/unknown-import",
						message: `${from} does not export ${name}`,
						file: folder + source,
						line: before.split("\n").length,
						column: before.length - before.lastIndexOf("\n"),
						hint: close ? `Did you mean ${close}?` : "It may have gone, or have another name now",
					};
				});
			});
		});
	});
}

function filesOf(pattern: string, root: string): string[] {
	if (!/[*?{[]/.test(pattern)) {
		const file = resolve(root, pattern);
		return existsSync(file) ? [file] : [];
	}
	// A pattern cannot start with "../", so the part before the first sign is the folder.
	const fixed = pattern.slice(0, pattern.search(/[^/]*[*?{[]/));
	const folder = resolve(root, fixed);
	const files = existsSync(folder) ? [...new Bun.Glob(pattern.slice(fixed.length)).scanSync({ cwd: folder })] : [];
	return files.filter((file) => !/(?:^|[\\/])(?:node_modules|target|vendor)[\\/]/.test(file)).sort().map((file) => join(folder, file));
}

function namesIn(file: string, match: string | undefined, types: boolean): Name[] {
	const text = readFileSync(file, "utf8");
	if (match === undefined && SCRIPT.test(file)) {
		return exportsOf(file, types, new Set());
	}
	if (match === undefined && file.endsWith(".py")) {
		const listed = pythonList(file, text);
		if (listed.length > 0) {
			return listed;
		}
	}
	const find = match === undefined ? PUBLIC[file.split(".").pop() ?? ""] : new RegExp(match, "gm");
	if (!find) {
		throw new Error(`covers cannot see what is public in ${displayPath(file)}. Say how with { files: "…", match: "^function (\\\\w+)" }, with the name between the brackets`);
	}
	return [...text.matchAll(find)].flatMap((found) => (found[1] === undefined ? [] : named(found[1], file, text, found.index + found[0].lastIndexOf(found[1]))));
}

/** The file of a module that is named from another one with dots, such as `.models`. */
function pythonModule(file: string, from: string): string | undefined {
	const [, dots = "", path = ""] = /^(\.*)([\w.]*)$/.exec(from) ?? [];
	if (!dots) {
		return undefined;
	}
	const place = join(dirname(file), ...Array(dots.length - 1).fill(".."), ...path.split("."));
	return [`${place}.py`, join(place, "__init__.py")].find(existsSync);
}

/** What a Python module says that it offers: in `__all__`, or else what an __init__.py takes from its own modules. */
function pythonList(file: string, text: string): Name[] {
	const all = /^__all__\b[^=\n]*=\s*[[(]([^\])]*)[\])]/m.exec(text);
	if (all) {
		const start = all.index + all[0].indexOf(all[1] ?? "");
		return [...(all[1] ?? "").matchAll(/(["'])(\w+)\1/g)].filter(([, , name = ""]) => !name.startsWith("__")).flatMap(({ 2: name = "", index }) => named(name, file, text, start + index + 1));
	}
	if (basename(file) !== "__init__.py") {
		return [];
	}
	return [...text.matchAll(/^from\s+\.[\w.]*\s+import\s+(?:\(([^)]*)\)|([^\n(#]+))/gm)].flatMap(({ 0: whole, 1: many, 2: one = "", index }) => {
		const list = (many ?? one).replace(/#.*/g, blank);
		const start = index + whole.indexOf(many ?? one, whole.indexOf("import") + 6);
		return [...list.matchAll(/(?:\w+\s+as\s+)?(\w+)\s*(?:,|$)/g)].filter(([, name = ""]) => !name.startsWith("_")).flatMap(({ 0: found, 1: name = "", index: at }) => named(name, file, text, start + at + found.lastIndexOf(name)));
	});
}

/** With the word before the name, which says whether it is only a type. */
const DECLARED = /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(const\s+enum|function\s*\*?|class|const|let|var|interface|type|enum|namespace)\s+([\p{L}_$][\p{L}\p{N}_$]*)/gmu;
const LISTED = /^export\s+(type\s+)?\{([^}]*)\}(?:\s*from\s*["']([^"']+)["'])?/gm;
const ALL = /^export\s+(?:type\s+)?\*(?:\s+as\s+([\w$]+))?\s+from\s*["']([^"']+)["']/gm;

/** What a module exports, also through other modules of the same package. */
function exportsOf(file: string, types: boolean, seen: Set<string>): Name[] {
	if (seen.has(file)) {
		return [];
	}
	seen.add(file);
	const text = readFileSync(file, "utf8");
	const own = [...text.matchAll(DECLARED)].filter(([found, kind = ""]) => !/\bdefault\b/.test(found) && (types || !isType(kind))).flatMap((found) => named(found[2] ?? "", file, text, found.index + found[0].length - (found[2]?.length ?? 0)));
	const listed = [...text.matchAll(LISTED)].flatMap(({ 0: all, 1: onlyTypes, 2: list = "", 3: from, index }) => {
		const start = index + all.indexOf("{") + 1;
		const origin = from === undefined ? file : moduleAt(file, from);
		if (onlyTypes && !types) {
			return [];
		}
		return [...list.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, (comment) => " ".repeat(comment.length)).matchAll(/(type\s+)?\b([\w$]+)(?:\s+as\s+([\w$]+))?\s*(?:,|$)/g)]
			.filter(([, type, name = "", as]) => (as ?? name) !== "default" && (types || !type) && !(origin && isLeftOut(name, origin, types)))
			.flatMap((found) => named(found[3] ?? found[2] ?? "", file, text, start + found.index + found[0].lastIndexOf(found[3] ?? found[2] ?? "")));
	});
	const all = [...text.matchAll(ALL)].flatMap(({ 0: found, 1: as, 2: from = "", index }) => {
		const origin = moduleAt(file, from);
		return as ? named(as, file, text, index + found.indexOf(as)) : origin ? exportsOf(origin, types, seen) : [];
	});
	return [...own, ...listed, ...all];
}

/** The file of a module beside this one. A package of somebody else has docs of its own. */
function moduleAt(file: string, from: string): string | undefined {
	if (!from.startsWith(".")) {
		return undefined;
	}
	const path = join(dirname(file), from);
	const bare = path.replace(/\.[cm]?jsx?$/, "");
	return [path, ...[".ts", ".tsx", ".mts", ".d.ts", ".js", ".mjs", ".jsx", "/index.ts", "/index.tsx", "/index.js"].map((end) => bare + end)].find((candidate) => SCRIPT.test(candidate) && existsSync(candidate));
}

const isType = (kind: string) => /^(?:interface|type)$/.test(kind);

/** Whether a name from another module is internal there, or only a type. */
function isLeftOut(name: string, file: string, types: boolean): boolean {
	const text = readFileSync(file, "utf8");
	const found = new RegExp(`^(?:export\\s+)?(?:declare\\s+)?(?:abstract\\s+)?(?:async\\s+)?(function\\s*\\*?|class|const|let|var|interface|type|enum|namespace)\\s+${RegExp.escape(name)}(?![\\w$])`, "m").exec(text);
	return found !== null && ((!types && isType(found[1] ?? "")) || hasMark(text, found.index));
}

/** Whether the comment right above a place says that it is internal. */
function hasMark(text: string, at: number): boolean {
	const above = text.slice(0, text.lastIndexOf("\n", at - 1) + 1).trimEnd();
	const comment = /(?:\/\*(?:(?!\*\/)[\s\S])*\*\/|(?:^[ \t]*(?:\/\/|#(?!\[)).*\n?)+)(?![\s\S])/m.exec(above)?.[0] ?? "";
	return /(?:^|[\s@*#/])internal\b/i.test(comment);
}

function named(name: string, file: string, text: string, at: number): Name[] {
	if (!name || hasMark(text, at)) {
		return [];
	}
	const before = text.slice(0, at);
	return [{ name, file, line: before.split("\n").length, column: at - before.lastIndexOf("\n") }];
}

/** Says whether the pages have a name. A name that is also a plain word only counts in code and in headings. */
function mentioned(config: ResolvedConfig, editions: LoadedEdition[], covered: Set<string>): (name: string) => boolean {
	const texts: string[] = [];
	const code: string[] = [];
	for (const { engine, config: own } of editions) {
		const pages = engine.pages().map((json) => JSON.parse(json) as Page).filter(({ fallback }) => !fallback);
		const written = pages.filter(({ origin, blog }) => !origin && !blog).flatMap(({ source }) => [source, ...engine.usedFiles(source)]);
		for (const file of new Set(written)) {
			const path = resolve(own.content, file);
			if (!existsSync(path) || covered.has(path)) {
				continue;
			}
			const text = readFileSync(path, "utf8");
			(MARKDOWN.test(file) ? texts : code).push(text);
		}
		// Pages from an OpenAPI file have no source of their own.
		code.push(...pages.filter(({ origin }) => origin).map((page) => JSON.stringify(page.body)));
	}
	const text = texts.join("\n\n");
	code.push(...(text.match(/^\s*(`{3,}|~{3,})[\s\S]*?^\s*\1|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\2(?!`)|^#{1,6}\s.*|\{[^{}\n]*\}|<[A-Z][^<>]*>/gm) ?? []));
	const words = (list: string[]) => new Set(list.flatMap((part) => part.match(/[\p{L}_$][\p{L}\p{N}_$]*/gu) ?? []));
	const inText = words([text]);
	const inCode = words(code);
	return (name) => inCode.has(name) || (!/^\p{L}?\p{Ll}+$/u.test(name) && inText.has(name));
}

