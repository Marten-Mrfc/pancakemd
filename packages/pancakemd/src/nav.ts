import { escape } from "./jsx-runtime";
import type { Crumb, NavItem, Navigation, Neighbour } from "./types";

/** Stands in the HTML where a component goes. */
export const SLOT = "\u{1}";

/** The only section of a site that has pages directly in the content folder. The engine names it. */
export const WHOLE_SITE = ".";

/**
 * A rendered sidebar, in which for each page only the link to it is marked and the groups around it are opened.
 * The positions are looked up once, because a category can have a thousand pages and a sidebar of 100 kB.
 */
export class RenderedSidebar {
	private links = new Map<string, number>();
	private groups = new Map<string, number>();
	private around: Map<string, string[]>;
	private encoded: Buffer | undefined;

	constructor(
		private text: string,
		items: NavItem[],
	) {
		for (const match of text.matchAll(/(href|data-pc-group)="([^"]*)"(?=( open)?)/g)) {
			const [found, name, value = "", open] = match;
			const positions = name === "href" ? this.links : this.groups;
			if (!open && !positions.has(value)) {
				positions.set(value, match.index + found.length);
			}
		}
		this.around = new Map(groupsAround(items));
	}

	html(href: string): string {
		let out = "";
		let from = 0;
		for (const [at, text] of this.inserts(href)) {
			out += this.text.slice(from, at) + text;
			from = at;
		}
		return out + this.text.slice(from);
	}

	/** The same as UTF-8. Encoding once and copying is much faster than encoding the whole sidebar for every page. */
	bytes(href: string): Buffer[] {
		const all = (this.encoded ??= Buffer.from(this.text));
		const parts: Buffer[] = [];
		let from = 0;
		for (const [at, text] of this.inserts(href)) {
			const to = all.length === this.text.length ? at : Buffer.byteLength(this.text.slice(0, at));
			parts.push(all.subarray(from, to), Buffer.from(text));
			from = to;
		}
		return [...parts, all.subarray(from)];
	}

	private inserts(href: string): [at: number, text: string][] {
		const link = this.links.get(escape(href));
		if (link === undefined) {
			return [];
		}
		const open = (this.around.get(href) ?? []).flatMap((key): [number, string][] => {
			const at = this.groups.get(key);
			return at === undefined ? [] : [[at, " open"]];
		});
		return [...open, [link, ' aria-current="page"'] as [number, string]].sort((a, b) => a[0] - b[0]);
	}
}

/** For every page the keys of the groups it is in. A key is the position in the tree, such as "2" or "2.0". */
export function groupsAround(items: NavItem[], parents: string[] = [], prefix = ""): [href: string, groups: string[]][] {
	return items.flatMap((item, i): [string, string[]][] => {
		if (item.type === "link") {
			return [[item.href, parents]];
		}
		const key = `${prefix}${i}`;
		const inside = [...parents, key];
		return [...(item.href ? [[item.href, inside] as [string, string[]]] : []), ...groupsAround(item.items, inside, `${key}.`)];
	});
}

export interface Place extends Neighbour {
	/** The groups around the page, outermost first. */
	groups: Crumb[];
	/** Address or name of the blog around the page. */
	blog?: string;
}

/** All pages in reading order. Links to other sections and websites are not part of it. */
export function flatten(items: NavItem[], groups: Crumb[] = [], out: Place[] = [], around?: string): Place[] {
	const section = groups.at(-1)?.title;
	for (const item of items) {
		if (item.type === "link") {
			if (item.elsewhere) {
				continue;
			}
			out.push({ title: item.title, href: item.href, section, groups, blog: around });
			continue;
		}
		const blog = item.blog ? (item.href ?? item.label) : around;
		if (item.href) {
			out.push({ title: item.label, href: item.href, section, groups, blog });
		}
		flatten(item.items, [...groups, { title: item.label, href: item.href }], out, blog);
	}
	return out;
}

export interface Step {
	href: string;
	title: string;
	trail: Crumb[];
	prev?: Neighbour;
	next?: Neighbour;
}

/**
 * Every page with the ones before and after it. The last page of a section leads to the next section. Posts are a row of
 * their own at the end, because they are news and not a part of the manual.
 */
export function readingOrder({ categories, sidebars }: Navigation): Step[] {
	const pages = Object.entries(sidebars).flatMap(([id, items]) => {
		const start = categories.find((category) => category.id === id);
		const list = flatten(items).map((page) => ({ ...page, id, start, blog: start?.blog ? id : page.blog }));
		if (!start || list.some(({ href }) => href === start.href)) {
			return list;
		}
		return [{ title: start.title, href: start.href, groups: [], id, start: undefined, blog: start.blog ? id : undefined }, ...list];
	});
	const rows = Map.groupBy(pages, ({ blog }) => blog);
	const manual = rows.get(undefined) ?? [];
	rows.delete(undefined);
	return [manual, ...rows.values()].flatMap((row) =>
		row.map(({ href, title, groups, id, start }, i) => {
			const beside = (at: number): Neighbour | undefined => {
				const page = row[at];
				return page && { title: page.title, href: page.href, section: page.id === id ? page.section : page.start?.title };
			};
			return { href, title, trail: start ? [{ title: start.title, href: start.href }, ...groups] : groups, prev: beside(i - 1), next: beside(i + 1) };
		}),
	);
}
