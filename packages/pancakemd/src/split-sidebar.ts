import { escape } from "./jsx-runtime";
import { groupsAround } from "./nav";
import type { NavItem } from "./types";

/** From this many characters on, a page has only the groups around it. That is around 600 links. */
const LARGE = 40_000;

const TAGS = /<details\b[^>]*>|<\/details>|<\/summary>/g;
const GROUP = /\bdata-pc-group="([^"]*)"/;
const CLOSED = " data-pc-part";

/** A list with this many entries has only the ones around the page. */
const LONG = 300;
/** A page and the pages near it mostly get the same entries, because the first one moves by this many at a time. */
const STEP = 50;
/** How many entries there are before that step and after it. */
const BESIDE = 50;

const LISTS = /<ul\b|<\/ul>|<li\b|\bhref="([^"]*)"/g;

interface Group {
	key: string;
	/** The group around it that is closed too. */
	parent?: string;
	/** Where an attribute can go in its tag. */
	tag: number;
	from: number;
	to: number;
}

interface LongList {
	/** Where each entry starts, and as last number where the last one ends. */
	at: number[];
	/** The address of the first link in each entry. */
	links: string[];
	/** The entry that has a link, for every link in the list. */
	entries: Map<string, number>;
}

/** What is inside one group, or the whole sidebar, with every group in it closed and almost empty. */
interface Level {
	bytes: Buffer;
	groups: Map<string, { tag: number; from: number; to: number }>;
	lists: LongList[];
}

/** A part of a level that a page does not have, with the HTML that stands there. */
interface Gap {
	from: number;
	to: number;
	link: string;
}

/** The HTML of the link to the entries before or after the ones on the page. It leads to the nearest of them. */
export type More = (direction: "before" | "after", href: string) => string;

/**
 * A sidebar for a section with thousands of pages, where the whole list on every page would make the site grow with the
 * square of its size. A closed group has only its first link, a long list only the entries around the page, and the
 * browser gets the rest from one file.
 */
export class SplitSidebar {
	private levels = new Map<string, Level>();
	private around: Map<string, string[]>;

	private constructor(
		private text: string,
		private groups: Map<string, Group>,
		items: NavItem[],
		private more: More,
	) {
		this.around = new Map(groupsAround(items));
	}

	/** Undefined for a small sidebar. `publish` writes the whole list and gives its address. */
	static of(text: string, items: NavItem[], publish: (html: string) => string, more: More): SplitSidebar | undefined {
		if (text.length < LARGE) {
			return undefined;
		}
		const groups = closedGroups(text);
		if (groups.size === 0 && longLists(text).length === 0) {
			return undefined;
		}
		const controls = more("before", "") + more("after", "");
		const rest = `<template data-pc-rest="${escape(publish(text))}">${controls}</template>`;
		return new SplitSidebar(text + rest, groups, items, more);
	}

	html(href: string): string {
		return Buffer.concat(this.bytes(href)).toString();
	}

	bytes(href: string): Buffer[] {
		const chain = (this.around.get(href) ?? []).filter((key) => this.groups.has(key));
		return this.pieces(undefined, chain, escape(href)).pieces;
	}

	/** The link to the page itself is looked for in the innermost group first, because a closed group can have it as its first link. */
	private pieces(key: string | undefined, chain: string[], href: string): { pieces: Buffer[]; found: boolean } {
		const level = this.level(key);
		const { bytes, groups } = level;
		const [next, ...rest] = chain;
		const open = next === undefined ? undefined : groups.get(next);
		const gaps = this.gaps(level, href, open?.tag);
		if (!open) {
			return marked(without(gaps, bytes, 0, bytes.length), href);
		}
		const inside = this.pieces(next, rest, href);
		const before = [...without(gaps, bytes, 0, open.tag), Buffer.from(" open"), bytes.subarray(open.tag + CLOSED.length, open.from)];
		const own = inside.found ? { pieces: before, found: true } : marked(before, href);
		return { pieces: [...own.pieces, ...inside.pieces, ...without(gaps, bytes, open.to, bytes.length)], found: own.found };
	}

	/** The entries of long lists that are far from the page, or from the group that opens at `open`. */
	private gaps({ lists }: Level, href: string, open = -1): Gap[] {
		return lists.flatMap(({ at, links, entries }): Gap[] => {
			const [start = 0] = at;
			const end = at.at(-1) ?? 0;
			const holdsOpen = open >= start && open < end;
			const index = holdsOpen ? at.findIndex((next) => next > open) - 1 : (entries.get(href) ?? 0);
			const step = index - (index % STEP);
			const first = Math.max(0, step - BESIDE);
			const last = Math.min(links.length, step + STEP + BESIDE);
			const before = { from: start, to: at[first] ?? 0, link: this.more("before", links[first - 1] ?? "") };
			const after = { from: at[last] ?? 0, to: end, link: this.more("after", links[last] ?? "") };
			return [before, after].filter(({ from, to }) => from < to);
		});
	}

	private level(key: string | undefined): Level {
		const known = this.levels.get(key ?? "");
		if (known) {
			return known;
		}
		const { from, to } = (key !== undefined && this.groups.get(key)) || { from: 0, to: this.text.length };
		const parts: Buffer[] = [];
		const groups: Level["groups"] = new Map();
		let size = 0;
		let at = from;
		const add = (text: string) => {
			const part = Buffer.from(text);
			parts.push(part);
			size += part.length;
			return size;
		};
		for (const group of this.groups.values()) {
			if (group.parent !== key) {
				continue;
			}
			const tag = add(this.text.slice(at, group.tag));
			const start = add(CLOSED + this.text.slice(group.tag, group.from));
			const first = /<a\b[\s\S]*?<\/a>/.exec(this.text.slice(group.from, group.to))?.[0] ?? "";
			groups.set(group.key, { tag, from: start, to: add(`<ul><li>${first}</li></ul>`) });
			at = group.to;
		}
		add(this.text.slice(at, to));
		const bytes = Buffer.concat(parts);
		const level = { bytes, groups, lists: longLists(bytes.toString()) };
		this.levels.set(key ?? "", level);
		return level;
	}
}

function without(gaps: Gap[], bytes: Buffer, from: number, to: number): Buffer[] {
	const parts: Buffer[] = [];
	let at = from;
	for (const gap of gaps) {
		if (gap.from >= from && gap.to <= to) {
			parts.push(bytes.subarray(at, gap.from), Buffer.from(gap.link));
			at = gap.to;
		}
	}
	return [...parts, bytes.subarray(at, to)];
}

/** With places in bytes. Of a long list inside another one only the outer one counts. */
function longLists(text: string): LongList[] {
	const open: LongList[] = [];
	let long: LongList[] = [];
	let from = 0;
	let size = 0;
	const byteAt = (index: number) => {
		size += Buffer.byteLength(text.slice(from, index));
		from = index;
		return size;
	};
	for (const { 0: tag, 1: href, index } of text.matchAll(LISTS)) {
		const list = open.at(-1);
		if (href !== undefined) {
			for (const { at, links, entries } of open) {
				const entry = at.length - 1;
				links[entry] ??= href;
				entries.set(href, entries.get(href) ?? entry);
			}
			continue;
		}
		if (tag === "<ul") {
			open.push({ at: [], links: [], entries: new Map() });
			continue;
		}
		list?.at.push(byteAt(index));
		if (tag === "</ul>") {
			open.pop();
			if (list && list.at.length > LONG) {
				long = [...long.filter(({ at }) => (at[0] ?? 0) < (list.at[0] ?? 0)), list];
			}
		}
	}
	return long;
}

function marked(pieces: Buffer[], href: string): { pieces: Buffer[]; found: boolean } {
	const link = Buffer.from(`href="${href}"`);
	for (const [i, piece] of pieces.entries()) {
		const at = piece.indexOf(link);
		if (at >= 0) {
			const end = at + link.length;
			const current = [piece.subarray(0, end), Buffer.from(' aria-current="page"'), piece.subarray(end)];
			return { pieces: [...pieces.slice(0, i), ...current, ...pieces.slice(i + 1)], found: true };
		}
	}
	return { pieces, found: false };
}

/** Groups that start closed, in the order of the text. */
function closedGroups(text: string): Map<string, Group> {
	const groups = new Map<string, Group>();
	const inside: (Group & { closed: boolean })[] = [];
	for (const { 0: tag, index } of text.matchAll(TAGS)) {
		const group = inside.at(-1);
		if (tag === "</details>") {
			inside.pop();
			if (group?.closed && group.from > 0) {
				group.to = index;
			}
			continue;
		}
		if (tag === "</summary>") {
			if (group && group.from === 0) {
				group.from = index + tag.length;
			}
			continue;
		}
		const name = GROUP.exec(tag);
		const own = {
			key: name?.[1] ?? "",
			parent: inside.findLast(({ closed }) => closed)?.key,
			tag: index + (name ? name.index + name[0].length : 0),
			from: 0,
			to: 0,
			closed: name !== null && !/\sopen\b/.test(tag),
		};
		inside.push(own);
		if (own.closed) {
			groups.set(own.key, own);
		}
	}
	return [...groups.values()].every(({ from, to }) => to > from) ? groups : new Map();
}
