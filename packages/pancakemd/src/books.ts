import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { join as address } from "node:path/posix";
import { isSidebarFile, readSidebar } from "./sidebars";

/** What the settings of another tool say about a site. */
export interface Book {
	title?: string;
	description?: string;
	/** The folder with the pages. */
	src?: string;
}

/** A page or group in the order of the pages. */
export interface Entry {
	text: string;
	href?: string;
	line: number;
	items: Entry[];
	/** Stands for all pages in this folder, in their usual order. */
	folder?: string;
}

type Values = Record<string, unknown>;

/** Files with an order of the pages in them, and how to find it. */
const ORDERS: Record<string, (settings: unknown, folder: string) => unknown> = {
	"_toc.yml": (settings) => [values(settings).root, ...list(values(settings).parts), ...list(values(settings).chapters), ...list(values(settings).sections), ...(Array.isArray(settings) ? settings : [])].filter(Boolean),
	"myst.yml": (settings) => values(values(settings).project).toc,
	"_quarto.yml": quartoOrder,
	"docs.json": mintlifyOrder,
	"mint.json": mintlifyOrder,
	"toc.yml": (settings, folder) => (existsSync(join(folder, "docfx.json")) || existsSync(join(folder, "../docfx.json")) ? withLists(settings, folder) : undefined),
	"conf.py": (_, folder) => toctrees(folder, "index"),
};
export const ORDER_FILES = Object.keys(ORDERS);

const LABELS = ["name", "title", "text", "label", "caption", "group", "tab", "anchor", "dropdown", "item", "product", "version", "section", "part"];
const PAGES = ["file", "href", "path", "link", "url", "root", "topicHref"];
const LISTS = ["items", "children", "chapters", "sections", "contents", "pages", "groups", "tabs", "anchors", "dropdowns", "products", "menu", "versions", "languages"];

/** The order in such a file, or nothing when it has none. */
export function bookOrder(file: string): Entry[] {
	return entries(isSidebarFile(file) ? readSidebar(file) : ORDERS[basename(file)]?.(parse(file), dirname(file)));
}

/** Tools call the same parts of a list by other names. */
function entries(value: unknown): Entry[] {
	if (Array.isArray(value)) {
		return value.flatMap(entry);
	}
	const lists = LISTS.flatMap((name) => list(values(value)[name]));
	return lists.flatMap(entry);
}

function entry(value: unknown): Entry[] {
	if (typeof value === "string") {
		return isPattern(value) || ENDPOINT.test(value) ? [] : [{ text: "", href: value, line: 1, items: [] }];
	}
	const own = values(value);
	const first = (names: string[]) => names.map((name) => own[name]).find((found): found is string => typeof found === "string" && found !== "");
	if (typeof own.folder === "string") {
		return [{ text: first(LABELS) ?? "", line: 1, items: [], folder: own.folder.replace(/^[./]+|\/+$/g, "") }];
	}
	const language = typeof own.language === "string" ? languageName(own.language) : undefined;
	const label = first(LABELS) ?? language ?? "";
	const isFile = /\.(?:qmd|md|ipynb|Rmd)$/.test(label);
	const items = entries(own);
	const page = first(PAGES) ?? (isFile ? label : undefined);
	const href = page && !isPattern(page) && !/toc\.(?:yml|json)$|\/$/.test(page) ? page : undefined;
	return href || items.length > 0 ? [{ text: isFile ? "" : label, href, line: 1, items }] : [];
}

/** Mintlify lists pages of its API as "GET /users". */
const ENDPOINT = /^(?:[\w./-]+ )?(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE|WEBHOOK) /i;

/** The links in `global` stand next to every list. */
function mintlifyOrder(settings: unknown): unknown {
	const { navigation } = values(settings);
	return Array.isArray(navigation) ? navigation : [values(navigation), values(values(navigation).global)].flatMap((part) => LISTS.flatMap((name) => list(part[name])));
}

function isPattern(value: string): boolean {
	return value.includes("*") || value === "auto" || /^-+$/.test(value);
}

function languageName(code: string): string {
	try {
		return new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
	} catch {
		return code;
	}
}

function quartoOrder(settings: unknown): unknown {
	const { book, website } = values(settings);
	const { chapters, appendices } = values(book);
	if (chapters) {
		return [...list(chapters), ...(appendices ? [{ part: "Appendices", chapters: appendices }] : [])];
	}
	const { sidebar } = values(website);
	return Array.isArray(sidebar) && sidebar.length > 1 ? sidebar : values(Array.isArray(sidebar) ? sidebar[0] : sidebar).contents;
}

/** The pages in the tables of contents of a page of Sphinx, with those of each page below it. */
function toctrees(folder: string, page: string, seen = new Set<string>()): unknown[] {
	const file = [".md", ".ipynb", ".markdown", ""].map((end) => join(folder, `${page}${end}`)).find((path) => /\.\w+$/.test(path) && existsSync(path));
	if (!file?.match(/\.(?:md|markdown)$/) || seen.has(file)) {
		return [];
	}
	seen.add(file);
	const blocks = readFileSync(file, "utf8").matchAll(/^([`:]{3,})\{toctree\}[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm);
	return [...blocks].flatMap(([, , body = ""]): unknown[] => {
		const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
		const caption = lines.find((line) => line.startsWith(":caption:"))?.slice(9).trim();
		const pages = lines.filter((line) => !/^(?::[\w-]+:|---$|[\w-]+: )/.test(line)).map((line) => {
			const [, title = "", target = line] = /^(.*?)\s*<([^>]+)>$/.exec(line) ?? [];
			const isWeb = /^[a-z]+:/i.test(target);
			const href = isWeb ? target : address(target.startsWith("/") ? "." : dirname(page), target.replace(/^\//, "").replace(/\.(?:md|rst|ipynb)$/, ""));
			return { title, href, items: isWeb ? [] : toctrees(folder, href, seen) };
		});
		return caption ? [{ title: caption, items: pages }] : pages;
	});
}

/** The list of DocFX, in which a folder or another `toc.yml` stands for the list in there. */
function withLists(settings: unknown, folder: string, place = "", depth = 0): unknown[] {
	return list(Array.isArray(settings) ? settings : values(settings).items).map((value) => {
		const own = values(value);
		const href = typeof own.href === "string" ? own.href : undefined;
		const items = own.items ? withLists(own.items, folder, place, depth) : undefined;
		const topic = typeof own.topicHref === "string" ? { topicHref: address(place, own.topicHref) } : {};
		if (!href || /^[a-z]+:|^[~/]/i.test(href)) {
			return { ...own, ...topic, items };
		}
		const other = href.endsWith("/") ? `${href}toc.yml` : href;
		const file = join(folder, place, other);
		if (!other.endsWith("toc.yml") || depth > 5 || !existsSync(file)) {
			return { ...own, ...topic, href: address(place, href), items };
		}
		const inside = withLists(parse(file), folder, address(place, dirname(other)), depth + 1);
		return { ...own, ...topic, href: undefined, items: [...inside, ...(items ?? [])] };
	});
}

/** Title, description and folder of the pages in the settings of another tool. */
export function readBook(root: string): Book | undefined {
	return readMdBook(root) ?? readMkdocs(root) ?? readScript(join(root, ".vitepress"), "config") ?? readScript(root, "docusaurus.config") ?? readSettings(root);
}

function readMdBook(root: string): Book | undefined {
	const book = values(values(parse(join(root, "book.toml"))).book);
	return existsSync(join(root, "book.toml")) ? { title: text(book.title), description: text(book.description), src: text(book.src) ?? "src" } : undefined;
}

/** Only single lines are read, because the rest of the file can have tags of Python. */
function readMkdocs(root: string): Book | undefined {
	const file = join(root, "mkdocs.yml");
	const settings = existsSync(file) ? readFileSync(file, "utf8") : "";
	const field = (name: string) => new RegExp(`^${name}:[ \\t]*(?:"([^"\\n]*)"|'([^'\\n]*)'|([^\\n#>|]+))`, "m").exec(settings)?.slice(1).find(Boolean)?.trim();
	return settings ? { title: field("site_name"), description: field("site_description"), src: field("docs_dir") } : undefined;
}

/** Settings that are a program. It is not run: only plain texts at its top are read. */
function readScript(folder: string, name: string): Book | undefined {
	const names = existsSync(folder) ? readdirSync(folder) : [];
	const file = names.find((found) => found.startsWith(`${name}.`) && /\.[cm]?[jt]s$/.test(found) && !found.slice(name.length + 1).includes("."));
	if (!file) {
		return undefined;
	}
	const code = readFileSync(join(folder, file), "utf8");
	const field = (key: string) => new RegExp(`^(?:\\t| {0,4})${key}:\\s*(["'])((?:(?!\\1).)+)\\1`, "m").exec(code)?.[2];
	return { title: field("title"), description: field("description") ?? field("tagline"), src: field("srcDir") };
}

/** The settings of Quarto, MyST, Mintlify, Hugo, Zola and Jekyll, of which the first with a title counts. */
function readSettings(root: string): Book | undefined {
	const quarto = values(parse(join(root, "_quarto.yml")));
	const myst = values(parse(join(root, "myst.yml")));
	const mintlify = values(parse(join(root, existsSync(join(root, "docs.json")) ? "docs.json" : "mint.json")));
	const hugo = values(parse(join(root, existsSync(join(root, "hugo.toml")) ? "hugo.toml" : "hugo.yaml")));
	const sphinx = /^project\s*=\s*(["'])(.+?)\1/m.exec(["conf.py", "docs/conf.py", "docs/source/conf.py", "doc/conf.py"].map((name) => join(root, name)).filter((file) => existsSync(file)).map((file) => readFileSync(file, "utf8"))[0] ?? "")?.[2];
	const jekyll = values(parse(join(root, "_config.yml")));
	const all = [{ title: sphinx }, values(quarto.book), values(quarto.website), values(myst.project), values(myst.site), { ...mintlify, title: mintlify.navigation && mintlify.name }, hugo, jekyll];
	const found = all.find(({ title }) => typeof title === "string" && title.trim() !== "" && !/[{<]/.test(title));
	return found && { title: text(found.title), description: text(found.description), src: found === jekyll && text(jekyll.source) !== "." ? text(jekyll.source) : undefined };
}

/** What is in a file, or nothing when it cannot be read. */
function parse(file: string): unknown {
	if (!existsSync(file)) {
		return undefined;
	}
	try {
		const content = readFileSync(file, "utf8");
		return file.endsWith(".toml") ? Bun.TOML.parse(content) : file.endsWith(".json") ? JSON.parse(content) : Bun.YAML.parse(content);
	} catch {
		return undefined;
	}
}

function text(value: unknown): string | undefined {
	return typeof value === "string" ? value.trim() : undefined;
}

function values(value: unknown): Values {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Values) : {};
}

function list(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}
