import { type ListItem, parseList } from "./list";

export interface FieldInfo {
	id?: string;
	/** All of these are HTML. */
	name: string;
	type: string;
	/** Without `default` in front. */
	default?: string;
	/** Everything else after the type, such as "required". */
	marks: string[];
	about: string;
	items: FieldInfo[];
}

export interface FieldList {
	before: string;
	after: string;
	items: FieldInfo[];
}

const CODE_NAME = /^\s*(?:<p>)?\s*(?:<a\b[^>]*>)?<(code|strong)>([\s\S]*?)<\/\1>(?:<\/a>)?/;
const PLAIN_NAME = /^\s*(?:<p>)?\s*()([^\s<,:]+)/;
const TOKEN = /<code>[\s\S]*?<\/code>|<[^>]*>|=&gt;|=>|&lt;|&gt;|[([{\])}]|,|:(?=\s|$)|\s(?:—|–|--?)(?=\s)|\s=\s/g;
const OPEN = ["&lt;", "(", "[", "{"];
const CLOSE = ["&gt;", ")", "]", "}"];
const FLAG = /^([\s\S]*?)(?:^|\s)(required|optional|deprecated)$/;

/** Reads "- `name` type, required, default `x`: Text" and "- `name` type = x required — Text", with lists for the fields inside. */
export function parseFields(html: string): FieldList | undefined {
	const list = parseList(html, true);
	const items = list?.items.map((item) => read(item, PLAIN_NAME));
	if (!list || !items?.every((item) => item !== undefined)) {
		return undefined;
	}
	return { before: list.before, after: list.after, items };
}

function read(item: ListItem, otherName?: RegExp): FieldInfo | undefined {
	const { whole = "", last } = item;
	const inside = last?.items.map((child) => read(child)) ?? [];
	const nested = inside.length > 0 && inside.every((child) => child !== undefined && child.type !== "");
	const html = nested && last ? whole.slice(0, last.from) + whole.slice(last.to) : whole;
	const start = CODE_NAME.exec(html) ?? otherName?.exec(html);
	if (!start) {
		return undefined;
	}
	const { parts, body } = split(html.slice(start[0].length));
	return {
		id: item.id,
		name: start[2] as string,
		...readParts(parts),
		about: paragraphs(body),
		items: nested ? (inside as FieldInfo[]) : [],
	};
}

/** Cuts the first line at commas and "=", up to the colon or dash where the text starts. Signs inside code or brackets stay. */
function split(html: string): { parts: string[]; body: string } {
	const end = html.search(/<\/p>|<[uo]l\b/);
	const line = end < 0 ? html : html.slice(0, end);
	const parts: string[] = [];
	let depth = 0;
	let from = 0;
	for (const { 0: token, index } of line.matchAll(TOKEN)) {
		depth = OPEN.includes(token) ? depth + 1 : CLOSE.includes(token) ? Math.max(0, depth - 1) : depth;
		const sign = token.trim();
		if (depth > 0 || !/^(?:,|:|=|[—–]|--?)$/.test(sign)) {
			continue;
		}
		parts.push(line.slice(from, index));
		from = index + token.length;
		if (sign !== "," && sign !== "=") {
			return { parts, body: html.slice(from) };
		}
		if (sign === "=") {
			parts.push("=");
		}
	}
	return { parts: [...parts, line.slice(from)], body: html.slice(line.length) };
}

/** Types are code, so printed quotes become straight ones again. */
function readParts(parts: string[]): Pick<FieldInfo, "type" | "default" | "marks"> {
	const out: Pick<FieldInfo, "type" | "default" | "marks"> = { type: "", marks: [] };
	const list = parts.map((part) => part.trim().replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'"));
	const [first = ""] = list;
	const bracketed = /^\(([\s\S]*)\)$/.exec(first)?.[1];
	if (bracketed !== undefined) {
		list.splice(0, 1, ...split(bracketed).parts.map((part) => part.trim()));
	}
	for (const [i, part] of list.entries()) {
		const flags: string[] = [];
		let value = part;
		for (let match = FLAG.exec(value); match; match = FLAG.exec(value)) {
			flags.unshift(match[2] as string);
			value = (match[1] as string).trim();
		}
		if (list[i - 1] === "=") {
			out.default = value;
		} else if (/^default\s/.test(value)) {
			out.default = value.slice("default".length).trim();
		} else if (i === 0) {
			out.type = value;
		} else if (value && value !== "=") {
			out.marks.push(value);
		}
		out.marks.push(...flags.filter((flag) => flag !== "optional"));
	}
	return out;
}

/** The first text has lost its opening tag, or never had one. */
function paragraphs(html: string): string {
	const text = html.trim();
	const at = text.search(/<(?:\/p>|(?:p|ul|ol|div|pre|table|blockquote|details|aside|section|figure)\b)/);
	const first = (at < 0 ? text : text.slice(0, at)).trim();
	const rest = at < 0 ? "" : text.slice(at).replace(/^<\/p>/, "").trim();
	return `${first && `<p>${first}</p>`}${rest}`;
}
