export interface ListItem {
	/** The item without its nested list. A single paragraph around it is removed. */
	html: string;
	items: ListItem[];
	/** The id that the engine gave the item, in a list of fields. */
	id?: string;
	/** With `source`: the item as it was written, and which part of that is its last nested list. */
	whole?: string;
	last?: { from: number; to: number; items: ListItem[] };
	/** Set for "- [ ]" and "- [x]" items. */
	checked?: boolean;
}

export interface ParsedList {
	/** What stands before and after the list. */
	before: string;
	after: string;
	ordered: boolean;
	items: ListItem[];
}

const TAG = /<(\/?)(ul|ol|li|div|aside|section|figure|details|blockquote|table)\b[^>]*>/g;
const CHECKBOX = /^\s*(<p>)?\s*<input[^>]*type="checkbox"[^>]*>\s*/;

/** Reads the first list in rendered HTML as a tree. Lists inside other blocks, such as an aside, stay part of the item. */
export function parseList(html: string, source = false): ParsedList | undefined {
	const stack: { item: ListItem; start: number; from: number; list: number; before: number }[] = [];
	const root: ListItem = { html: "", items: [] };
	let blocks = 0;
	let lists = 0;
	let start = -1;
	let ordered = false;
	for (const match of html.matchAll(TAG)) {
		const [tag, slash, name] = match;
		const end = match.index + tag.length;
		if (name !== "ul" && name !== "ol" && name !== "li") {
			blocks += slash ? -1 : 1;
			continue;
		}
		if (blocks > 0) {
			continue;
		}
		const open = stack.at(-1);
		if (name === "li") {
			if (!slash) {
				const id = / id="([^"]*)"/.exec(tag)?.[1];
				stack.push({ item: { html: "", items: [], ...(id && { id }) }, start: end, from: end, list: 0, before: 0 });
				continue;
			}
			stack.pop();
			if (open) {
				if (source) {
					open.item.whole = html.slice(open.start, match.index);
				}
				open.item.html = tidy(open.item, open.item.html + html.slice(open.from, match.index));
				(stack.at(-1)?.item ?? root).items.push(open.item);
			}
			continue;
		}
		if (!slash) {
			if (lists === 0) {
				start = match.index;
				ordered = name === "ol";
			}
			if (open) {
				open.item.html += html.slice(open.from, match.index);
				open.list = match.index - open.start;
				open.before = open.item.items.length;
			}
			lists++;
			continue;
		}
		lists--;
		if (open) {
			open.from = end;
			if (source) {
				open.item.last = { from: open.list, to: end - open.start, items: open.item.items.slice(open.before) };
			}
		}
		if (lists === 0) {
			return { before: html.slice(0, start).trim(), after: html.slice(end).trim(), ordered, items: root.items };
		}
	}
	return undefined;
}

function tidy(item: ListItem, html: string): string {
	const box = CHECKBOX.exec(html);
	if (box) {
		item.checked = / checked/.test(box[0]);
	}
	const text = (box ? (box[1] ?? "") + html.slice(box[0].length) : html).trim();
	if (!text.startsWith("<p>") || text.includes("<p>", 3)) {
		return text;
	}
	return text.slice(3).replace("</p>", "").trim();
}
