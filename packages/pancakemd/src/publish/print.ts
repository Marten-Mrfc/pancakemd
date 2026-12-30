import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LoadedEdition } from "../editions";
import { translator } from "../i18n/text";
import { SLOT, flatten } from "../nav";
import { siteNavigation } from "../nav-config";
import type { Page } from "../types";

export const PRINT_ROUTE = "/print/";

interface Part {
	href: string;
	/** Starts the ids of this page, so that two pages can have the same heading. */
	id: string;
	title: string;
	depth: number;
}

/** What does not belong on paper, or needs a script. */
const LEFT_OUT = "script, template, .pc-breadcrumbs, .pc-actions, .pc-feedback, .pc-meta, .pc-pager";
/** Attributes with ids of other elements. */
const REFERENCES = ["id", "for", "headers", "list", "popovertarget", "aria-labelledby", "aria-describedby", "aria-controls", "aria-details", "aria-owns"];
/** Attributes that can point to a pattern, mask or arrow head elsewhere in a drawing. */
const DRAWN = ["fill", "stroke", "mask", "clip-path", "filter", "marker-start", "marker-mid", "marker-end", "style"];

/** The home page and the pages of every sidebar, in the order of the navigation. A landing page is no text to print. */
function sectionsOf({ engine, config }: LoadedEdition): { title: string; parts: Part[] }[] {
	const { categories, sidebars } = siteNavigation(engine, config);
	const seen = new Set<string>();
	const sections = Object.entries(sidebars).flatMap(([name, items]) => {
		const parts = flatten(items).flatMap(({ href, title, groups }): Part[] => {
			const path = href.split("#")[0] ?? "";
			if (!path.startsWith(config.base) || seen.has(path) || !existsSync(fileOf(config, path))) {
				return [];
			}
			seen.add(path);
			return [{ href: path, id: `p-${path.slice(config.base.length).replace(/\/$/, "").replaceAll("/", "-") || "home"}`, title, depth: groups.length }];
		});
		return parts.length > 0 ? [{ title: categories.find(({ id }) => id === name)?.title ?? config.title, parts }] : [];
	});
	const home = JSON.parse(engine.page("/") ?? "null") as Page | null;
	if (home && !seen.has(config.base) && home.frontmatter.layout !== "home") {
		const part = { href: config.base, id: "p-home", title: home.title, depth: 0 };
		return [{ title: config.title, parts: [part] }, ...sections];
	}
	return sections;
}

function fileOf({ out, base }: { out: string; base: string }, href: string): string {
	return join(out, decodeURI(href.slice(base.length)), "index.html");
}

/** The page around all pages, for the renderer. */
export function printShell(edition: LoadedEdition): string {
	const { config, site, language } = edition;
	const t = translator(language.text, language.code);
	const sections = sectionsOf(edition).map(({ title, parts }) => ({ title, pages: parts.map(({ id, title, depth }) => ({ href: `#${id}`, title, depth })) }));
	const page: Page = {
		source: "print",
		route: PRINT_ROUTE,
		category: null,
		title: config.title,
		titleSource: "file",
		description: config.description ?? null,
		excerpt: null,
		draft: false,
		frontmatter: { seoTitle: `${t("actions.print")} | ${config.title}`, layout: "minimal", noindex: true, llms: false, feedback: false },
		headings: [],
		body: { html: SLOT, slots: [{ name: "PrintPage", kind: "component", props: { base: site.base, sections } }] },
		lastUpdated: null,
		reading: { words: 0, minutes: 1 },
	};
	return JSON.stringify(page);
}

const LINK = '<link rel="stylesheet"';
const STYLE = "<style data-pc-css=";

/** Adds the links to styles and the styles in a page. Those are most of every page, so only new names are read whole. */
function addStyles(page: Buffer, styles: Map<string, string>): void {
	const found: { at: number; tag: string; text: string }[] = [];
	for (const start of [LINK, STYLE]) {
		for (let at = page.indexOf(start); at >= 0; at = page.indexOf(start, at + 1)) {
			const end = page.indexOf(">", at) + 1;
			const tag = page.toString("utf8", at, end);
			if (!styles.has(tag)) {
				found.push({ at, tag, text: start === LINK ? tag : page.toString("utf8", at, page.indexOf("</style>", end) + "</style>".length) });
			}
		}
	}
	for (const { tag, text } of found.sort((a, b) => a.at - b.at)) {
		styles.set(tag, text);
	}
}

/**
 * Puts the finished pages into the shell. Only the scripts of the shell run, such as search: components show all they
 * have without theirs, which is what paper needs.
 */
export function fillPrintPage(edition: LoadedEdition, shell: string): string {
	const { config } = edition;
	const parts = sectionsOf(edition).flatMap((section) => section.parts);
	const ids = new Map(parts.map(({ href, id }) => [href, id]));
	const known = new Map<string, string>();
	addStyles(Buffer.from(shell), known);
	const styles = new Map(known);
	const rewrite = partRewriter(ids);
	const bodies = parts.map((part) => {
		const page = readFileSync(fileOf(config, part.href));
		addStyles(page, styles);
		const start = page.indexOf(">", page.indexOf("<main")) + 1;
		return rewrite(page.toString("utf8", start, page.lastIndexOf("</main>")), part);
	});
	const links = [...styles].flatMap(([tag, style]) => (known.has(tag) ? [] : style)).join("");
	return new HTMLRewriter()
		.on("head", { element: (head) => void head.append(links, { html: true }) })
		.on("main", { element: (main) => void main.append(bodies.join("\n"), { html: true }) })
		.transform(shell);
}

/** Makes a page a part of the print page. All pages share the rewriter, because it takes long to make. */
function partRewriter(ids: Map<string, string>): (main: string, part: Part) => string {
	let id = "";
	let href = "";
	const own = (name: string) => `${id}-${name}`;
	const rewriter = new HTMLRewriter().on(LEFT_OUT, { element: (element) => void element.remove() });
	// Asking for one attribute is much faster than going through all of an element.
	const change = (name: string, to: (value: string) => string, selector = `[${name}]`) =>
		rewriter.on(selector, { element: (element) => void element.setAttribute(name, to(element.getAttribute(name) ?? "")) });
	for (const name of REFERENCES) {
		change(name, (value) => value.split(" ").map(own).join(" "));
	}
	for (const name of DRAWN) {
		change(name, (value) => value.replace(/url\(#([^)]+)\)/g, (_, target) => `url(#${own(target)})`), `[${name}*="url(#"]`);
	}
	change("href", (value) => inside(value, href, ids));
	rewriter.on("[loading]", { element: (element) => void element.removeAttribute("loading") });
	return (main, part) => {
		({ id, href } = part);
		return `<section class="pc-print-part" id="${id}">${rewriter.transform(main)}</section>`;
	};
}

/** A link to a page that is in here too leads to its place in here. */
function inside(link: string, page: string, ids: Map<string, string>): string {
	const [path = "", hash] = link.split("#");
	const id = ids.get(path || page);
	return id ? `#${id}${hash ? `-${hash}` : ""}` : link;
}
