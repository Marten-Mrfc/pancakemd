/** A part of a page, with its place in the text of that page. */
export interface Block {
	start: number;
	end: number;
	html: string;
	/** The tag that opens it, or nothing for loose text. */
	open: string;
	name: string;
}

const TAG = /<!--[\s\S]*?-->|<(script|style|textarea)\b[\s\S]*?<\/\1\s*>|<(\/?)([a-zA-Z][\w:-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/g;
const EMPTY = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** The elements and loose texts that stand directly between two places of a page. */
export function blocksIn(page: string, from: number, to: number): Block[] {
	const blocks: Block[] = [];
	const inside: string[] = [];
	const tags = new RegExp(TAG);
	let start = from;
	let open = "";
	const add = (end: number, name: string) => {
		const html = page.slice(start, end);
		if (html.trim()) {
			blocks.push({ start, end, html, open, name });
		}
		start = end;
		open = "";
	};
	tags.lastIndex = from;
	for (let tag = tags.exec(page); tag && tag.index < to; tag = tags.exec(page)) {
		const [text, raw, slash, given = ""] = tag;
		const name = given.toLowerCase();
		const end = tag.index + text.length;
		if (slash) {
			const at = inside.lastIndexOf(name);
			inside.length = at < 0 ? inside.length : at;
			if (at === 0) {
				add(end, name);
			}
			continue;
		}
		if (inside.length === 0) {
			add(tag.index, "");
			open = text;
		}
		if (raw || !name || EMPTY.has(name) || text.endsWith("/>")) {
			if (inside.length === 0) {
				add(end, raw ?? name);
			}
			continue;
		}
		inside.push(name);
	}
	add(to, inside[0] ?? "");
	return blocks;
}

/** The place between the opening and the closing tag of a block. */
export function insideOf({ start, end, html, open }: Block): [from: number, to: number] {
	return [start + open.length, Math.max(start + open.length, end - (html.length - html.lastIndexOf("</")))];
}

/** The first element whose opening tag begins with this text. */
export function findBlock(page: string, open: string): Block | undefined {
	const at = page.indexOf(open);
	return at < 0 ? undefined : blocksIn(page, at, page.length)[0];
}
