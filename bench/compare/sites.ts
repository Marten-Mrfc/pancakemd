import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Kind, files, markOf, page, routeOf } from "./pages";
import { environment } from "./process";

/** Outside this repository: package managers and git would take the sites for a part of it. */
export const WORK = process.env.COMPARE_FOLDER ?? join(homedir(), ".cache/pancakemd-compare");
const FOLDER = join(import.meta.dir, "tools");

/** What stands in tool.json. */
export interface Tool {
	label: string;
	/** Folder for the pages. */
	pages: string;
	build: string[];
	dev: string[];
	/** Folder that the build writes. */
	out: string;
	/** Everything that the tool keeps for the next build. */
	caches: string[];
	/** Name of the file for the first page. */
	index?: string;
	env?: Record<string, string>;
	/** Takes part in every second round only, because a build takes more than about ten seconds. */
	slow?: boolean;
	/** Takes part in these sessions only. */
	only?: string[];
	/** Uses the build before it when only some pages changed. */
	keeps?: boolean;
	/** The file that has the title of the site, "Bench". */
	config: string;
	/** What a build makes beside the pages. */
	makes: string;
	/** Selectors for the search in the browser. */
	search?: { open: string; result: string };
}

export const TOOLS: Record<string, Tool> = Object.fromEntries(
	readdirSync(FOLDER)
		.sort()
		.map((name) => [name, JSON.parse(readFileSync(join(FOLDER, name, "tool.json"), "utf8")) as Tool]),
);
/** The same PancakeMD once more: the difference between the two is noise. */
TOOLS["pancakemd-again"] = { ...(TOOLS.pancakemd as Tool), label: "PancakeMD, measured again" };

/** The pages of a site: made ones, or a folder with Markdown that people really wrote. */
export type Source = { kind: Kind; pages: number } | { real: string };

export interface Site {
	name: string;
	tool: Tool;
	root: string;
	/** For every page the texts that its HTML must have. */
	wanted: Map<string, string[]>;
	env: Record<string, string>;
}

/** What a tool reads before it can start: its packages, its settings and the pages. */
export function readBefore({ root, tool }: Site): string[] {
	return ["node_modules", ".venv", tool.pages, ...tool.caches].map((path) => join(root, path)).filter(existsSync);
}

export function remove(root: string, paths: string[]): void {
	for (const path of paths) {
		rmSync(join(root, path), { recursive: true, force: true });
	}
}

function write(path: string, content: string | Uint8Array): void {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, content);
}

const templateOf = (name: string) => join(FOLDER, name.replace(/-again$/, ""), "files");

/** Files that people wrote: a page counts when its title is there. */
function realPages(folder: string): { path: string; text: string; title: string }[] {
	return readdirSync(folder, { recursive: true, encoding: "utf8" })
		.filter((path) => path.endsWith(".md") && !/(^|\/)(index|readme)\.md$/i.test(path))
		.sort()
		.map((path) => {
			const text = readFileSync(join(folder, path), "utf8");
			return { path, text, title: /^title: (.*)$/m.exec(text)?.[1]?.trim() ?? "" };
		});
}

/** Installed packages stay, everything else is new. */
export function create(name: string, source: Source): Site {
	const tool = TOOLS[name] as Tool;
	const root = join(WORK, name);
	remove(root, [tool.pages, tool.out, ...tool.caches]);
	cpSync(templateOf(name), root, { recursive: true });
	write(join(root, tool.pages, tool.index ?? "index.md"), `---\ntitle: Bench\n${name === "docusaurus" ? "slug: /\n" : ""}---\n\nHello.\n`);
	const env = environment({ ...tool.env, HUGO_CACHEDIR: join(WORK, "hugo-cache") });
	const site: Site = { name, tool, root, wanted: new Map(), env };
	if ("real" in source) {
		for (const { path, text, title } of realPages(source.real)) {
			write(join(root, tool.pages, "docs", path), text);
			site.wanted.set(`docs/${path.slice(0, -".md".length)}`, [title]);
		}
		return site;
	}
	for (let i = 0; i < source.pages; i++) {
		for (const { path, content } of files(source.kind, i)) {
			write(join(root, tool.pages, path), content);
		}
		site.wanted.set(routeOf(i), [markOf(i)]);
	}
	return site;
}

/** Writes plain page i again with another text or title. A new number adds a page. */
export function change(site: Site, i: number, mark = "first", title = `Page ${i}`): void {
	write(join(site.root, site.tool.pages, `${routeOf(i)}.md`), page("plain", i, title, mark));
	site.wanted.set(routeOf(i), [markOf(i, mark), title]);
}

export function rename(site: Site, title: string): void {
	const file = join(site.root, site.tool.config);
	writeFileSync(file, readFileSync(file, "utf8").replace(/Bench\w*/, title));
	if (site.name !== "hugo-bare") {
		const others = (site.wanted.get(routeOf(0)) ?? []).filter((text) => !text.startsWith("Bench"));
		site.wanted.set(routeOf(0), [...others, title]);
	}
}

export function fileOf(site: Site, route: string): string {
	const out = join(site.root, site.tool.out);
	return [`${route}/index.html`, `${route}.html`].map((path) => join(out, path)).find(existsSync) ?? "";
}

/** A build that leaves out pages, or shows old text, does not count. */
export function check(site: Site): void {
	for (const [route, texts] of site.wanted) {
		const file = fileOf(site, route);
		const html = file && readFileSync(file, "utf8");
		const missing = texts.find((text) => !html.includes(text));
		if (!file || missing !== undefined) {
			throw new Error(`the build has no ${file ? `"${missing}" in ${basename(route)}` : route}`);
		}
	}
}

export function weigh(folder: string): { files: number; bytes: number } {
	const all = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
	return { files: all.length, bytes: all.reduce((sum, file) => sum + statSync(join(file.parentPath, file.name)).size, 0) };
}
