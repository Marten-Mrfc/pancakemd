import type { BunPlugin } from "bun";
import { join } from "node:path";
import { textFile } from "./assets";
import { exportsOf, graphOf, locate, moduleName, scanner } from "./client-graph";
import type { ResolvedConfig } from "./config";
import { sourceFiles } from "./files";
import type { Texts } from "./i18n/text";
import { ownModules } from "./own-modules";
import { PACKAGE } from "./package-dir";
import type { PageFile } from "./page-files";
import { type ReadyMade, type ReadyScript, inPackage, isInPackage, readyDevScript, readyScripts } from "./ready-made";

const PLURAL = /\.(?:zero|one|two|few|many|other)$/;
/** What stands between two quotes of the same kind. Looks ahead, so that a closing quote can also be the start of one. */
const QUOTED = /(["'`])(?=([^"'`\n]+)\1)/g;
const MAIN = "client.js";
const IMPORTS = /(?:\bfrom|\bimport)\s*"\.\/([^"]+\.js)"/g;
const LATER = /\bimport\("\.\/([^"]+)\.js"\)/g;
const ENTRY = "pancakemd-client-entry";
const READY = "pancakemd-ready";
const RUNTIME = join(PACKAGE, "src/client/runtime.ts");

/** Helpers that many components use, which cost less in `client.js` than as a file of their own. */
const COMMON = ["client-tools.ts", "choice.ts"].map((name) => join(PACKAGE, "theme", name));

/** Name and file. */
type Script = [string, string];

export interface ClientFile extends Pick<ReadyScript, "name" | "code"> {
	/** The names of the files that it imports at once, when they are known. */
	imports?: string[];
}

/** One script with everything, for the dev server. */
export async function buildClient(config: ResolvedConfig): Promise<string> {
	const clients = [...sourceFiles(config).clients];
	const [own, others] = ownScripts(clients);
	const ready = readyDevScript(partsOf(others, []));
	return (ready && (await withOwn(ready.code, ready.exports, own, false))) ?? (await inOneFile(clients, [], false));
}

async function inOneFile(clients: Script[], exported: string[], minify: boolean): Promise<string> {
	const [file] = await bundle({ client: [startScripts(clients), ...exported.map(passOn)].join("\n") }, minify);
	return file?.code ?? "";
}

/** Those of the site, and those of the default theme. */
function ownScripts(scripts: Script[]): [Script[], Script[]] {
	return [scripts.filter(([, file]) => !isInPackage(file)), scripts.filter(([, file]) => isInPackage(file))];
}

/**
 * Adds scripts of the site to the ready-made script of every page, which is much faster than making it again.
 * Undefined when one needs more of PancakeMD than that script gives, or has files that load later.
 */
async function withOwn(code: string, exported: string[], own: Script[], minify: boolean): Promise<string | undefined> {
	if (own.length === 0) {
		return code;
	}
	const given = new Set(exported.map((file) => join(PACKAGE, file)));
	const scan = scanner();
	const { files, later } = graphOf(own.map(([, file]) => file), (file) => (given.has(file) ? { imports: [], exports: [], passesOn: false } : scan(file)));
	if (later.size > 0 || [...files].some((file) => isInPackage(file) && !given.has(file))) {
		return undefined;
	}
	const ready: BunPlugin = {
		name: READY,
		setup(build) {
			build.onResolve({ filter: /.*/ }, ({ path, importer, namespace }) => {
				if (namespace === READY) {
					return { path, external: true };
				}
				return path === READY || given.has(locate(path, importer) ?? "") ? { path: MAIN, namespace: READY } : undefined;
			});
			build.onLoad({ filter: /.*/, namespace: READY }, () => ({ contents: code, loader: "js" }));
		},
	};
	const [file] = await bundle({ client: `${passOn(READY)}\n${startScripts(own)}` }, minify, ready);
	return file?.code;
}

/**
 * `client.js` for every page, a file for each of the given components, one for everything that `import()` gets,
 * the code that those share, and the texts of other languages.
 */
export async function buildClientFiles(config: ResolvedConfig, scripts: PageFile[]): Promise<ClientFile[]> {
	const [everywhere, alone] = splitScripts(config, scripts);
	const files = (await readyFiles(everywhere, alone)) ?? (await bundleTogether(everywhere, alone)).files.map(withNames);
	const [main, ...others] = config.languages;
	const onEveryPage = new Set(files.find(({ name }) => name === MAIN)?.quoted.map(textName));
	const all = new Set(files.flatMap(({ quoted }) => quoted));
	return [
		...files.map(({ name, code, quoted, imports }) => {
			const texts = textsIn(new Set(quoted), main?.text ?? {}).filter(([key]) => name === MAIN || !onEveryPage.has(textName(key)));
			return { name, code: addTexts(texts) + code, imports };
		}),
		...others.map(({ code, text }) => ({ name: textFile(code), code: addTexts(textsIn(all, text)) })),
	];
}

async function readyFiles(everywhere: Script[], alone: [string, Script[]][]): Promise<ReadyScript[] | undefined> {
	const [own, others] = ownScripts(everywhere);
	const ready = readyScripts(partsOf(others, alone));
	const main = ready?.files.find(({ name }) => name === MAIN);
	if (!ready || !main || own.length === 0) {
		return ready?.files;
	}
	const code = await withOwn(main.code, ready.exports, own, true);
	return code === undefined ? undefined : ready.files.map((file) => (file === main ? withNames({ name: MAIN, code }) : file));
}

function withNames(file: ClientFile): ReadyScript {
	return { ...file, quoted: [...new Set(quotedIn(file.code))], imports: directImports(file) };
}

/** The scripts of the default theme, for `scripts/compile.ts`. */
export async function defaultScripts(config: ResolvedConfig, scripts: PageFile[]): Promise<ReadyMade["scripts"]> {
	const [everywhere, alone] = splitScripts(config, scripts);
	const { files, shared } = await bundleTogether(everywhere, alone);
	return { of: partsOf(everywhere, alone), exports: shared.map(inPackage), files: files.map(withNames) };
}

/** What dev has for a site without scripts of its own, for `scripts/compile.ts`. */
export async function defaultDevScript(config: ResolvedConfig): Promise<ReadyMade["devScript"]> {
	const clients = [...sourceFiles(config).clients];
	const scan = scanner();
	const shared = [...shareable([...graphOf([RUNTIME, ...COMMON], scan).files], (file) => exportsOf(file, scan))];
	return { of: partsOf(clients, []), exports: shared.map(inPackage), code: await inOneFile(clients, shared, true) };
}

/** The ones for every page, and those of each of the given files. */
function splitScripts(config: ResolvedConfig, scripts: PageFile[]): [Script[], [string, Script[]][]] {
	const clients = [...sourceFiles(config).clients];
	const names = new Set(scripts.flatMap(({ parts }) => parts));
	return [clients.filter(([name]) => !names.has(name)), scripts.map(({ name, parts }) => [name, clients.filter(([part]) => parts.includes(part))])];
}

function partsOf(everywhere: Script[], alone: [string, Script[]][]): string {
	const files = (list: Script[]) => list.map(([, file]) => inPackage(file));
	return JSON.stringify([files(everywhere), ...alone.map(([name, list]) => [name, ...files(list)])]);
}

/** The files that each script imports at once, without `client.js`, which every page has. */
export function importsOf(files: ClientFile[]): Record<string, string[]> {
	const direct = new Map(files.map((file) => [file.name, file.imports ?? directImports(file)]));
	const all = files.map(({ name }): [string, string[]] => {
		const found = new Set(direct.get(name));
		for (const file of found) {
			direct.get(file)?.forEach((next) => found.add(next));
		}
		found.delete(MAIN);
		found.delete(name);
		return [name.replace(/\.js$/, ""), [...found]];
	});
	return Object.fromEntries(all.filter(([, found]) => found.length > 0));
}

function directImports({ code }: ClientFile): string[] {
	return Array.from(code.matchAll(IMPORTS), ([, file = ""]) => file);
}

/** Gets what a script imports together with it, instead of after the browser has read it. */
function together(files: ClientFile[]): ClientFile[] {
	const imports = importsOf(files);
	return files.map(({ name, code }) => ({
		name,
		code: code.replace(LATER, (call, file: string) => {
			const more = imports[file] ?? [];
			return more.length === 0 ? call : `(${more.map((other) => `import("./${other}").catch(()=>{})`).join()},${call})`;
		}),
	}));
}

/**
 * Code that both `client.js` and other files need is in `client.js`, and the others import it from there. A bundler
 * would put it in more files, and the browser finds out about those only after it has read the first.
 */
async function bundleTogether(everywhere: Script[], alone: [string, Script[]][]): Promise<{ files: ClientFile[]; shared: string[] }> {
	const scan = scanner();
	const main = graphOf([RUNTIME, ...COMMON, ...everywhere.map(([, file]) => file)], scan);
	const rest = graphOf([...alone.flatMap(([, list]) => list.map(([, file]) => file)), ...main.later], scan);
	const later = new Set([...main.later, ...rest.later]);
	for (const file of graphOf(later, scan).files) {
		rest.files.add(file);
	}
	const shared = shareable([...main.files].filter((file) => file === RUNTIME || rest.files.has(file)), (file) => exportsOf(file, scan));
	const laterNames = uniqueNames(later, new Set(["client", ...alone.map(([name]) => name)]));
	const own = Object.fromEntries(alone.map(([name, list]) => [name, startScripts(list)]));
	const loaded = [...laterNames].map(([file, name]): [string, string] => [name, passOn(file)]);
	const client = [startScripts(everywhere), ...[...shared].map(passOn)].join("\n");
	const [first, others] = await Promise.all([
		bundle({ client }, true, laterImports(laterNames)),
		bundle({ ...own, ...Object.fromEntries(loaded) }, true, laterImports(laterNames), fromClient(shared)),
	]);
	return { files: together([...first, ...others]), shared: [...shared] };
}

/** `import()` keeps pointing to a file of its own. */
function laterImports(names: Map<string, string>): BunPlugin {
	return {
		name: "pancakemd-later",
		setup(build) {
			build.onResolve({ filter: /.*/ }, ({ path, importer, kind }) => {
				const name = kind === "dynamic-import" ? names.get(locate(path, importer) ?? "") : undefined;
				return name === undefined ? undefined : { path: `./${name}.js`, external: true };
			});
		},
	};
}

/** The modules whose exports can all be exports of `client.js`: none has a name that an earlier one has. */
function shareable(files: string[], exportsOf: (file: string) => string[] | undefined): Set<string> {
	const taken = new Set(["default"]);
	return new Set(
		files.filter((file) => {
			const names = exportsOf(file);
			if (!names?.length || names.some((name) => taken.has(name))) {
				return false;
			}
			names.forEach((name) => taken.add(name));
			return true;
		}),
	);
}

/** Takes these modules from `client.js`. */
function fromClient(shared: Set<string>): BunPlugin {
	return {
		name: "pancakemd-shared",
		setup(build) {
			build.onResolve({ filter: /.*/ }, ({ path, importer }) => {
				const file = locate(path, importer);
				return file !== undefined && shared.has(file) ? { path: "./client.js", external: true } : undefined;
			});
		},
	};
}

function uniqueNames(files: Iterable<string>, taken: Set<string>): Map<string, string> {
	const names = new Map<string, string>();
	for (const file of files) {
		const base = moduleName(file);
		let name = base;
		for (let i = 2; taken.has(name); i++) {
			name = `${base}-${i}`;
		}
		taken.add(name);
		names.set(file, name);
	}
	return names;
}

/** Bundles pieces of source text, each into a file with its name. */
async function bundle(entries: Record<string, string>, minify: boolean, ...plugins: BunPlugin[]): Promise<ClientFile[]> {
	const names = Object.keys(entries);
	if (names.length === 0) {
		return [];
	}
	const virtual: BunPlugin = {
		name: ENTRY,
		setup(build) {
			build.onResolve({ filter: new RegExp(`^${ENTRY}:`) }, ({ path }) => ({ path: path.slice(ENTRY.length + 1), namespace: ENTRY }));
			build.onLoad({ filter: /.*/, namespace: ENTRY }, ({ path }) => ({ contents: entries[path] ?? "", loader: "js" }));
		},
	};
	const result = await Bun.build({
		entrypoints: names.map((name) => `${ENTRY}:${name}`),
		naming: { chunk: "shared-[hash].[ext]" },
		splitting: names.length > 1,
		plugins: [virtual, ...plugins, ownModules],
		minify,
		target: "browser",
		throw: false,
	});
	if (!result.success) {
		throw new Error(`the browser scripts could not be built\n${result.logs.map(String).join("\n")}`);
	}
	return Promise.all(
		result.outputs.map(async (output) => ({ name: output.path.replace(/^.*[/:]/, ""), code: await output.text() })),
	);
}

/** Puts the interface texts that the scripts mention in front of them, so one bundle serves every language. */
export function clientWithText(client: string, texts: Texts): string {
	return `${textScript(client, texts)}${client}`;
}

/** The interface texts that a script mentions. */
export function textScript(client: string, texts: Texts): string {
	return addTexts(usedTexts(client, texts));
}

function usedTexts(client: string, texts: Texts): [string, string][] {
	return textsIn(new Set(quotedIn(client)), texts);
}

function quotedIn(code: string): string[] {
	return Array.from(code.matchAll(QUOTED), ([, , name = ""]) => name);
}

function textsIn(quoted: ReadonlySet<string>, texts: Texts): [string, string][] {
	return Object.entries(texts).filter(([key]) => quoted.has(textName(key)));
}

function textName(key: string): string {
	return key.replace(PLURAL, "");
}

/** Texts that are already there stay: the file with another language runs first. */
function addTexts(texts: [string, string][]): string {
	return texts.length === 0
		? ""
		: `(t=>{const all=globalThis.__pancakemdText??={};for(const key in t)all[key]??=t[key]})(${JSON.stringify(Object.fromEntries(texts))});\n`;
}

function passOn(file: string): string {
	return `export * from ${JSON.stringify(file)};`;
}

function startScripts(list: Script[]): string {
	return [
		`import { start } from ${JSON.stringify(RUNTIME)};`,
		...list.map(([, file], i) => `import * as c${i} from ${JSON.stringify(file)};`),
		`start([${list.map(([name], i) => `[${JSON.stringify(name)}, c${i}.default]`).join(", ")}]);`,
	].join("\n");
}
