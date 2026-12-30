import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { type Entry, ORDER_FILES, bookOrder } from "./books";
import type { Diagnostic } from "./diagnostics";
import type { NativeEngine } from "./native";
import { flatten } from "./nav";
import { pageRoute } from "./routes";
import { isSidebarFile, sidebarFiles } from "./sidebars";
import type { NavItem, Navigation, Page } from "./types";

/** Files in which other tools keep the order of the pages: mdBook and GitBook, docsify, and GitHub wikis. */
const NAMES = ["SUMMARY.md", "_sidebar.md", "_Sidebar.md"];
const MKDOCS = "mkdocs.yml";
const OUTSIDE = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const ITEM = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(.*)$/;
const LINK = /^!?\[((?:\\.|\[[^\]]*\]|[^\]\\])*)\]\(\s*(?:<([^>]*)>|((?:\\.|\([^)]*\)|[^\s()])*))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/;
const WIKI_LINK = /^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/;

/** The file with the order of the pages, as a path from the content folder: in that folder, or the settings of MkDocs beside it. */
export function findOutline(content: string, root: string): string | undefined {
	const names = existsSync(content) ? new Set(readdirSync(content)) : new Set<string>();
	const above = relative(content, join(root, MKDOCS)).replaceAll("\\", "/");
	if (content.endsWith(".docc")) {
		return [...names].find((name) => name.endsWith(".md") && links(read(join(content, name))) > 0);
	}
	const others = [...new Set([content, root])].flatMap((folder) => ORDER_FILES.map((name) => join(folder, name)).filter((file) => existsSync(file)).map((file) => relative(content, file).replaceAll("\\", "/")));
	const sidebars = [...new Set([content, root])].flatMap(sidebarFiles).map((file) => relative(content, file).replaceAll("\\", "/"));
	return [...NAMES.filter((name) => names.has(name)), above, ...others, ...sidebars].find((name) => links(read(join(content, name))) > 0);
}

function read(file: string): Entry[] {
	if (!existsSync(file)) {
		return [];
	}
	if (ORDER_FILES.includes(basename(file)) || isSidebarFile(file)) {
		return bookOrder(file);
	}
	const text = readFileSync(file, "utf8");
	if (dirname(file).endsWith(".docc")) {
		return readTopics(text, dirname(file));
	}
	return file.endsWith(MKDOCS) ? readMkdocs(text) : readOutline(text);
}

/** The list below `## Topics` in the first page of DocC, which names pages without their folder. */
function readTopics(text: string, folder: string): Entry[] {
	const files = new Map(readdirSync(folder, { recursive: true, encoding: "utf8" }).map((path) => [basename(path, ".md"), path.replaceAll("\\", "/")]));
	const topics = /^## Topics\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)?.[1] ?? "";
	return readOutline(topics.replace(/<doc:([^>#]+)[^>]*>/g, (_, name: string) => `[](${files.get(name) ?? name})`));
}

/** The `nav` of a `mkdocs.yml`, which has the same shape. Only that part is read, because the rest can have tags of Python. */
function readMkdocs(text: string): Entry[] {
	const nav = /^nav:[^\n]*\n((?:[ \t-][^\n]*\n|\s*\n|#[^\n]*\n)*)/m.exec(`${text}\n`);
	const first = nav ? text.slice(0, nav.index).split("\n").length : 1;
	const read = (item: unknown): Entry => {
		if (typeof item === "string") {
			return { text: "", href: item, line: first, items: [] };
		}
		const [label = "", value] = Object.entries(Object(item))[0] ?? [];
		return Array.isArray(value) ? withPage({ text: label, line: first, items: value.map(read) }) : { text: label, href: String(value ?? ""), line: first, items: [] };
	};
	try {
		const list = Bun.YAML.parse(nav?.[1] ?? "");
		return Array.isArray(list) ? list.map(read) : [];
	} catch {
		return [];
	}
}

/** An index at the start of a group is the page of the group. */
function withPage(group: Entry): Entry {
	const [first, ...rest] = group.items;
	return first?.href && /(?:^|\/)(?:index|README)\.md$/.test(first.href) && !first.text ? { ...group, href: first.href, items: rest } : group;
}

/** The sidebar that such a file describes. Pages that it leaves out are on the site, but not in the sidebar. */
export function outlineNavigation(engine: Pick<NativeEngine, "page" | "navigation">, { content, outline, base }: { content: string; outline: string; base: string }, problems: Diagnostic[] = []): NavItem[] {
	const used = new Set<string>();
	const build = (entries: Entry[]): NavItem[] =>
		entries.flatMap(({ text, href, line, items, folder }): NavItem[] => {
			const inside = folder === undefined ? build(items) : pagesIn(folder);
			if (folder !== undefined && !text) {
				return inside;
			}
			const link = href === undefined ? undefined : target(href, text, line);
			if (inside.length === 0) {
				return link ? [link] : [];
			}
			if (!text && !link) {
				return inside;
			}
			return [{ type: "group", label: text || (link?.title ?? ""), href: link?.elsewhere ? undefined : link?.href, items: inside }];
		});
	const pagesIn = (folder: string): NavItem[] => {
		const { sidebars } = JSON.parse(engine.navigation()) as Navigation;
		const inside = itemsBelow(Object.values(sidebars).flat(), `${base}${pageRoute(`/${folder}/x`).slice(1, -2)}`);
		const [whole] = inside;
		if (inside.length === 1 && whole?.type === "group") {
			return marked(whole.href ? [{ type: "link", title: whole.label, href: whole.href }, ...whole.items] : whole.items);
		}
		return marked(inside);
	};
	const marked = (items: NavItem[]) => {
		flatten(items).forEach(({ href }) => used.add(`/${href.slice(base.length)}`));
		return items;
	};
	const target = (href: string, text: string, line: number): (NavItem & { type: "link" }) | undefined => {
		if (OUTSIDE.test(href)) {
			return { type: "link", title: text || href, href, elsewhere: true };
		}
		const path = decode(href.replace(/[?#].*$/, ""));
		const plain = `/${path.replace(/^\/+/, "").replace(/\.html$/, "")}`;
		const written = pageRoute(plain);
		const json = engine.page(written) ?? undefined;
		const route = json ? written : (routeOfId(content, plain) ?? written);
		if (!path || used.has(route)) {
			return undefined;
		}
		const page = json ?? engine.page(route);
		if (!page) {
			problems.push({ level: "warning", code: "nav/missing-page", file: outline, line, message: `the page ${path} does not exist` });
			return undefined;
		}
		used.add(route);
		const { title, draft } = JSON.parse(page) as Page;
		return { type: "link", title: text || title, href: `${base}${route.slice(1)}`, draft };
	};
	return build(read(join(content, outline)));
}

/** The items of the group that has all pages with this start of their address. */
function itemsBelow(items: NavItem[], start: string): NavItem[] {
	return items.flatMap((item) => {
		const links = flatten([item]);
		if (links.length > 0 && links.every(({ href }) => href.startsWith(start) && href !== start)) {
			return [item];
		}
		return item.type === "group" ? itemsBelow(item.items, start) : [];
	});
}

/** Docusaurus calls a page by the `id` in its frontmatter, when it has one. */
function routeOfId(content: string, path: string): string | undefined {
	const folder = join(content, dirname(path));
	const id = basename(path);
	const files = /\.\w+$/.test(id) || !existsSync(folder) ? [] : readdirSync(folder).filter((name) => /\.mdx?$/.test(name));
	const file = files.find((name) => {
		const [, head = ""] = /^---\r?\n([\s\S]*?)\n---/.exec(readFileSync(join(folder, name), "utf8")) ?? [];
		return /^id:\s*["']?(.*?)["']?\s*$/m.exec(head)?.[1] === id;
	});
	return file && pageRoute(`${dirname(path)}/${file}`);
}

/** Reads a list of links, in which an item without a link, or a heading, is the name of a group. */
export function readOutline(text: string): Entry[] {
	const top: Entry[] = [];
	let section = top;
	let open: { indent: number; items: Entry[] }[] = [];
	const lines = text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, "")).split(/\r?\n/);
	for (const [index, line] of lines.entries()) {
		const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line);
		if (heading) {
			open = [];
			section = top;
			if (top.length > 0 || !line.startsWith("# ")) {
				const group = entry(heading[1] ?? "", index + 1);
				top.push(group);
				section = group.items;
			}
			continue;
		}
		const item = ITEM.exec(line);
		const indent = (item?.[1] ?? "").replaceAll("\t", "    ").length;
		const made = entry((item?.[2] ?? line).trim(), index + 1);
		if (!item && made.href === undefined) {
			continue;
		}
		open = item ? open.filter((parent) => parent.indent < indent) : [];
		(open.at(-1)?.items ?? section).push(made);
		if (item) {
			open.push({ indent, items: made.items });
		}
	}
	return top;
}

function entry(text: string, line: number): Entry {
	const start = text.replace(/^(?:\*\*|__|\[[ xX]\]\s+)/, "");
	const wiki = WIKI_LINK.exec(start);
	if (wiki) {
		return { text: plain(wiki[1] ?? ""), href: wiki[2] ?? wiki[1], line, items: [] };
	}
	const link = LINK.exec(start);
	return link ? { text: plain(link[1] ?? ""), href: link[2] ?? link[3], line, items: [] } : { text: plain(text), line, items: [] };
}

function plain(text: string): string {
	return text
		.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]+>|:[a-z\d_+-]+:/g, "")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\*\*|__|`/g, "")
		.replace(/\\(.)/g, "$1")
		.trim();
}

function links(entries: Entry[]): number {
	return entries.reduce((sum, { href, items, folder }) => sum + (href || folder ? 1 : 0) + links(items), 0);
}

function decode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}
