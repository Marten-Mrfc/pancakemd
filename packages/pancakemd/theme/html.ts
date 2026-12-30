/** One top-level piece of rendered HTML. Text between elements has an empty tag. */
export interface HtmlNode {
	tag: string;
	attributes: string;
	inner: string;
	outer: string;
	/** Where the node begins in the HTML it was read from. */
	start: number;
}

const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

/** Splits rendered HTML into its top-level nodes. A stray or missing closing tag ends up in the text or the last node. */
export function parseHtml(html: string): HtmlNode[] {
	return nodesUntil(html, () => false);
}

/** The first top-level element that fits. What comes after it is not read, which saves much on a long page. */
export function findNode(html: string, fits: (node: HtmlNode) => boolean): HtmlNode | undefined {
	const last = nodesUntil(html, fits).at(-1);
	return last?.tag && fits(last) ? last : undefined;
}

function nodesUntil(html: string, isLast: (node: HtmlNode) => boolean): HtmlNode[] {
	const nodes: HtmlNode[] = [];
	const text = (from: number, to: number) => {
		const value = html.slice(from, to);
		if (value.replace(/<!--[\s\S]*?-->/g, "").trim()) {
			nodes.push({ tag: "", attributes: "", inner: value, outer: value, start: from });
		}
	};
	let from = 0;
	TAG.lastIndex = 0;
	for (let match = TAG.exec(html); match; match = TAG.exec(html)) {
		const [whole, slash, name, attributes = ""] = match;
		if (!name || slash) {
			continue;
		}
		const tag = name.toLowerCase();
		const start = match.index;
		const inside = start + whole.length;
		const [innerEnd, end] = VOID.has(tag) || whole.endsWith("/>") ? [inside, inside] : closing(html, tag, inside);
		text(from, start);
		const node = { tag, attributes, inner: html.slice(inside, innerEnd), outer: html.slice(start, end), start };
		nodes.push(node);
		if (isLast(node)) {
			return nodes;
		}
		from = end;
		TAG.lastIndex = end;
	}
	text(from, html.length);
	return nodes;
}

const SAME_TAG = new Map<string, RegExp>();

/** Where an element ends. Only tags with its own name are looked at, because most of a page is inside a few elements. */
function closing(html: string, tag: string, inside: number): [number, number] {
	let same = SAME_TAG.get(tag);
	if (!same) {
		const skipped = RAW.has(tag) ? "" : "<!--[\\s\\S]*?-->|<(?:script|style)\\b[\\s\\S]*?</(?:script|style)>|";
		same = new RegExp(`${skipped}<(/?)${tag}(?![\\w-])(?:"[^"]*"|'[^']*'|[^"'>])*>`, "gi");
		SAME_TAG.set(tag, same);
	}
	let depth = 1;
	same.lastIndex = inside;
	for (let match = same.exec(html); match; match = same.exec(html)) {
		const [whole, slash] = match;
		if (slash === undefined || (!slash && (whole.endsWith("/>") || RAW.has(tag)))) {
			continue;
		}
		depth += slash ? -1 : 1;
		if (depth === 0) {
			return [match.index, match.index + whole.length];
		}
	}
	return [html.length, html.length];
}

export function attribute(attributes: string, name: string): string | undefined {
	const match = new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`).exec(attributes);
	const value = match?.[1] ?? match?.[2];
	return value === undefined ? undefined : decode(value);
}

/** The text a reader sees, on one line. */
export function plainText(html: string): string {
	return decode(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "").replace(TAG, ""))
		.replace(/\s+/g, " ")
		.trim();
}

/** All images in rendered HTML, each with its <picture> when it has one. */
export function images(html: string): { html: string; attributes: string }[] {
	return [...html.matchAll(/<picture\b[\s\S]*?<\/picture>|<img\b(?:"[^"]*"|'[^']*'|[^"'>])*>/g)].map(([outer]) => ({
		html: outer,
		attributes: /<img\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/.exec(outer)?.[1] ?? "",
	}));
}

export function imageSize(attributes: string): { width: number; height: number } | undefined {
	const width = Number(attribute(attributes, "width"));
	const height = Number(attribute(attributes, "height"));
	return width > 0 && height > 0 ? { width, height } : undefined;
}

/** The same as `theme_slug` in the engine, which links to these anchors and tags. */
export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^\p{Alphabetic}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "");
}

function decode(text: string): string {
	return text.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity] ?? entity);
}
