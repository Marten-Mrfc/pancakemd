import { posix } from "node:path";
import { titleOf } from "./frontmatter";
import type { NavEntry } from "../../types";
import type { NavItem, Page } from "./types";

/** What `nav` in the config takes: a list for each section, or one list for the whole site. */
export type OldNav = Record<string, NavEntry[]> | NavEntry[];

export interface Folder {
	title?: string;
	description?: string;
	order?: number;
	collapsed?: boolean;
}

interface Group {
	label: string;
	files: string[];
	auto?: string;
	/** The page that the name of the group leads to. */
	page?: string;
}

/**
 * Turns the old sidebar into order, labels and folder names.
 * Returns what folders cannot say: `nav` for the sections that have groups of their own.
 */
export function applyNav(nav: NavItem[], pages: Page[], folders: Map<string, Folder>, place: string, renames = new Map<string, string>()): OldNav {
	const byFile = new Map(pages.map((page) => [page.file, page]));
	const rank = new Map<string, number>();
	const groups: Group[] = [];

	const visit = (items: NavItem[]): string[] =>
		items.flatMap((item) => {
			const own = item.file === undefined ? [] : [item.file];
			const listed = item.auto === undefined ? [] : filesIn(item.auto, pages);
			for (const file of [...own, ...listed]) {
				rank.set(file, rank.get(file) ?? rank.size);
			}
			const page = item.file === undefined ? undefined : byFile.get(item.file);
			if (page && item.label && !item.items) {
				page.changes.sidebarLabel = item.label === titleOf(page) ? undefined : item.label;
			}
			const place = groups.length;
			const files = [...own, ...listed, ...visit(item.items ?? [])];
			if (item.label && files.length > 0 && (item.items || item.auto !== undefined)) {
				groups.splice(place, 0, { label: item.label, files, auto: item.auto, page: item.file });
			}
			return files;
		});
	const listed = visit(nav);
	if (listed.length === 0) {
		return {};
	}
	const lost = nameFolders(groups, listed, folders);
	orderFolder("", rank, byFile, folders);
	hideOthers(pages, rank, folders);
	const isSpread = lost.some((files) => new Set(files.map((file) => sectionOf(file, place)).filter((name) => name !== "")).size > 1);
	if (lost.length > 0 && place === "" && (isSpread || pages.some(isLoose))) {
		for (const page of pages) {
			forgetOrder(page, folders, ".");
		}
		return new SectionNav("", place, pages, renames).entries(nav);
	}
	const navs = sectionNavs(nav, lost, place, pages, renames);
	for (const file of byFile.keys()) {
		if (withoutNumber(sectionOf(file, place)) in navs) {
			forgetOrder(byFile.get(file), folders, place);
		}
	}
	return navs;
}

export function folderOf(file: string): string {
	const folder = posix.dirname(file);
	return folder === "." ? "" : folder;
}

export function isIndex(file: string): boolean {
	return /(^|\/)(_?index|readme)\.(mdx?|markdown|[qr]md)$/i.test(file);
}

/** A page next to the folders makes the whole site one section. */
function isLoose({ file, changes }: Page): boolean {
	return folderOf(file) === "" && !isIndex(file) && !/^404\.mdx?$/.test(file) && changes.sidebar !== false;
}

/** With `nav` in the config, the order and names of folders inside the section would say the same twice. */
function forgetOrder(page: Page | undefined, folders: Map<string, Folder>, place: string): void {
	if (!page) {
		return;
	}
	if (page.changes.order !== undefined) {
		page.changes.order = undefined;
	}
	for (let folder = folderOf(page.file); folder.includes("/") || (place !== "" && folder !== ""); folder = folderOf(folder)) {
		folders.delete(folder);
	}
}

function filesIn(folder: string, pages: Page[]): string[] {
	const place = (page: Page) => Number(page.changes.order ?? Number.POSITIVE_INFINITY);
	return pages
		.filter(({ file }) => folder === "" || file.startsWith(`${folder}/`))
		.sort((a, b) => (folderOf(a.file) === folderOf(b.file) ? place(a) - place(b) || 0 : 0) || natural(a.file, b.file))
		.map(({ file }) => file);
}

function natural(a: string, b: string): number {
	return a.localeCompare(b, "en", { numeric: true });
}

/**
 * A group whose pages are exactly the listed pages of one folder gives its name to that folder.
 * Returns the pages of the other groups.
 */
function nameFolders(groups: Group[], listed: string[], folders: Map<string, Folder>): string[][] {
	const named = new Set<string>();
	return groups.flatMap(({ label, files, auto, page }) => {
		const folder = auto || common(files.map(folderOf));
		const all = new Set(listed.filter((file) => file.startsWith(`${folder}/`)));
		const isOwnPage = page !== undefined && !isIndex(page) && folderOf(page) === folder;
		if (isOwnPage || folder === "" || named.has(folder) || new Set(files).size < all.size) {
			return [files];
		}
		named.add(folder);
		folders.set(folder, { ...folders.get(folder), title: label });
		return [];
	});
}

/** The sidebar of a section whose groups are not folders, for `nav` in the config. */
class SectionNav {
	private used = new Set<string>();

	constructor(
		private section: string,
		private place: string,
		private pages: Page[],
		private renames: Map<string, string>,
	) {}

	entries(items: NavItem[]): NavEntry[] {
		return items.flatMap((item): NavEntry[] => {
			if (item.href) {
				return [{ label: item.label ?? item.href, href: item.href }];
			}
			const own = item.file === undefined ? [] : this.page(item.file);
			const listed = item.auto === undefined ? [] : filesIn(item.auto, this.pages).flatMap((file) => this.page(file));
			const inside = [...own, ...listed, ...this.entries(item.items ?? [])];
			const isGroup = item.label && inside.length > 0 && (item.items || item.auto !== undefined);
			return isGroup ? [{ label: item.label as string, items: inside }] : inside;
		});
	}

	private page(file: string): NavEntry[] {
		if (this.used.has(file)) {
			return [];
		}
		this.used.add(file);
		const path = posix.join(this.place, this.renames.get(file) ?? file).replace(/\.mdx?$/, "");
		if (this.section === "") {
			return [path];
		}
		return [path.startsWith(`${this.section}/`) ? path.slice(this.section.length + 1) : `/${path}`];
	}
}

/** The section of a page: the first folder in `content`. Pages outside of a folder have none. */
function sectionOf(file: string, place: string): string {
	const path = posix.join(place, file);
	return path.includes("/") ? (path.split("/")[0] ?? "") : "";
}

function sectionNavs(nav: NavItem[], lost: string[][], place: string, pages: Page[], renames: Map<string, string>): Record<string, NavEntry[]> {
	const section = (files: string[]) => files.map((file) => sectionOf(file, place)).find((name) => name !== "") ?? "";
	const wanted = new Set(lost.map(section).filter((name) => name !== ""));
	const files = (item: NavItem): string[] => [
		...(item.file === undefined ? [] : [item.file]),
		...(item.auto === undefined ? [] : filesIn(item.auto, pages)),
		...(item.items ?? []).flatMap(files),
	];
	return Object.fromEntries(
		[...wanted].map((name) => {
			const items = nav.filter((item) => section(files(item)) === name);
			const [only] = items;
			const isSection = items.length === 1 && only?.items && only.items.some((item) => item.items);
			const inside = isSection ? [...(only.file ? [{ file: only.file }] : []), ...(only.items ?? [])] : items;
			return [withoutNumber(name), new SectionNav(name, place, pages, renames).entries(inside)];
		}),
	);
}

export function withoutNumber(name: string): string {
	return name.replace(/^\d{1,3}[-_. ]+(?=\D)/, "");
}

function common(folders: string[]): string {
	const [first = "", ...rest] = folders;
	const parts = first === "" ? [] : first.split("/");
	while (parts.length > 0 && !rest.every((folder) => `${folder}/`.startsWith(`${parts.join("/")}/`))) {
		parts.pop();
	}
	return parts.join("/");
}

/** Writes an order where the names of files and folders do not already give it. */
function orderFolder(folder: string, rank: Map<string, number>, pages: Map<string, Page>, folders: Map<string, Folder>): void {
	const prefix = folder === "" ? "" : `${folder}/`;
	const children = new Map<string, number>();
	for (const [file, place] of rank) {
		if (!file.startsWith(prefix)) {
			continue;
		}
		const [name = "", ...rest] = file.slice(prefix.length).split("/");
		const child = prefix + name;
		if (rest.length === 0 && isIndex(file)) {
			continue;
		}
		children.set(child, Math.min(place, children.get(child) ?? place));
	}
	const wanted = [...children].sort((a, b) => a[1] - b[1]).map(([child]) => child);
	const isNatural = wanted.every((child, i) => i === 0 || natural(wanted[i - 1] ?? "", child) < 0);
	for (const [i, child] of wanted.entries()) {
		const page = pages.get(child);
		const order = isNatural ? undefined : i + 1;
		if (page) {
			page.changes.order = order;
			continue;
		}
		folders.set(child, { ...folders.get(child), order });
		orderFolder(child, rank, pages, folders);
	}
}

/** The old sidebar left these out, so the new one does too. */
function hideOthers(pages: Page[], rank: Map<string, number>, folders: Map<string, Folder>): void {
	for (const page of pages) {
		if (rank.has(page.file)) {
			continue;
		}
		if (!isIndex(page.file)) {
			page.changes.sidebar = false;
		} else if (![...rank.keys()].some((file) => file.startsWith(`${folderOf(page.file)}/`)) && folderOf(page.file) !== "") {
			page.changes.sidebar = false;
			folders.delete(folderOf(page.file));
		}
	}
}
