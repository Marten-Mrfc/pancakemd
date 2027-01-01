import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, posix } from "node:path";
import { runConfig } from "./config-file";
import { type NavItem, type Notes, type Page, list, record, text } from "./types";

/** One line of `_meta.js` or `meta.json`, in the words that both have in common. */
interface Line {
	/** A page or folder by its name. */
	name?: string;
	label?: string;
	href?: string;
	isHeading?: boolean;
	isHidden?: boolean;
	/** All pages and folders that no other line names. */
	isRest?: boolean;
	/** The pages of the folder without a group around them. */
	isOpen?: boolean;
}

interface Menu {
	title?: string;
	lines: Line[];
}

type Menus = Map<string, Menu>;

/** The order that Nextra keeps in a `_meta.js` and Fumadocs in a `meta.json`, one for each folder. */
export async function readMenus(pages: string, notes: Notes): Promise<Menus> {
	const menus: Menus = new Map();
	const files = existsSync(pages) ? readdirSync(pages, { recursive: true, encoding: "utf8" }).map((file) => file.replaceAll("\\", "/")) : [];
	for (const file of files.filter((name) => /(^|\/)(_meta\.[cm]?[jt]sx?|_meta\.json|meta\.json)$/.test(name) && !name.includes("node_modules"))) {
		const folder = posix.dirname(file) === "." ? "" : posix.dirname(file);
		try {
			const settings = file.endsWith(".json") ? JSON.parse(readFileSync(join(pages, file), "utf8")) : await runConfig(join(pages, file));
			menus.set(folder, basename(file).startsWith("_") ? nextra(record(settings)) : fumadocs(record(settings)));
		} catch {
			notes.add("The order of this folder could not be read", file);
		}
	}
	return menus;
}

function nextra(settings: Record<string, unknown>): Menu {
	const lines = Object.entries(settings).flatMap(([name, value]): Line[] => {
		const { type, title, href, display } = record(value);
		const label = text(value) ?? text(title);
		if (name === "*") {
			return [];
		}
		if (type === "separator") {
			return [{ label, isHeading: true }];
		}
		return text(href) ? [{ label: label ?? name, href: text(href) }] : type === "menu" ? [] : [{ name, label, isHidden: display === "hidden" }];
	});
	return { lines: [...lines, { isRest: true }] };
}

function fumadocs({ title, pages }: Record<string, unknown>): Menu {
	const lines = pages === undefined ? [{ isRest: true }] : list(pages).map(String).map((line): Line => {
		const heading = /^---(?:\[[^\]]*\])?(.*?)---$/.exec(line)?.[1];
		const [, label, href] = /^(?:external:)?(?:\[[^\]]*\])?\[([^\]]*)\]\(([^)]+)\)$/.exec(line) ?? [];
		if (heading !== undefined) {
			return { label: heading.trim(), isHeading: true };
		}
		if (href) {
			return { label, href };
		}
		if (line === "..." || line === "z...a") {
			return { isRest: true };
		}
		return { name: line.replace(/^(?:!|\.\.\.)/, "").replace(/^\.\//, ""), isHidden: line.startsWith("!"), isOpen: line.startsWith("...") };
	});
	return { title: text(title), lines };
}

/** The sidebar that the files with an order describe. */
export function menuNav(menus: Menus, pages: Page[], hasParts: boolean): NavItem[] {
	const files = new Set(pages.map(({ file }) => file));
	const pageOf = (path: string) => [".mdx", ".md", "/index.mdx", "/index.md"].map((end) => path + end).find((file) => files.has(file));
	const isFolder = (path: string) => pages.some(({ file }) => file.startsWith(`${path}/`));

	const inside = (folder: string): NavItem[] => {
		const prefix = folder ? `${folder}/` : "";
		const names = [...new Set(pages.filter(({ file }) => file.startsWith(prefix)).map(({ file }) => (file.slice(prefix.length).split("/")[0] ?? "").replace(/\.mdx?$/, "")))];
		const sorted = names.sort((a, b) => Number(b === "index") - Number(a === "index") || a.localeCompare(b, "en", { numeric: true }));
		const lines = menus.get(folder)?.lines ?? [{ isRest: true }];
		const used = new Set(lines.flatMap(({ name }) => name ?? []));
		const items: NavItem[] = [];
		let group = items;
		for (const line of lines) {
			if (line.isHeading) {
				group = [];
				items.push(...(line.label ? [{ label: line.label, items: group }] : []));
				group = line.label ? group : items;
				continue;
			}
			if (line.href) {
				group.push({ label: line.label, href: line.href });
				continue;
			}
			const wanted = line.isRest ? sorted.filter((name) => !used.has(name)) : line.name && !line.isHidden ? [line.name] : [];
			group.push(...wanted.flatMap((name) => item(posix.join(folder, name), line)));
		}
		return items.filter(({ items: own }) => !own || own.length > 0);
	};
	const item = (path: string, { label, isOpen }: Line): NavItem[] => {
		const file = pageOf(path);
		if (!isFolder(path)) {
			return file ? [{ file, label }] : [];
		}
		const own = inside(path).filter((entry) => entry.file !== file || entry.items);
		if (isOpen) {
			return [...(file ? [{ file }] : []), ...own];
		}
		const name = posix.basename(path);
		const title = label ?? menus.get(path)?.title ?? titleIn(pages, file) ?? words(hasParts ? name.replace(/^\((.*)\)$/, "$1") : name);
		return [{ label: title, file, items: own }];
	};
	return inside("");
}

function titleIn(pages: Page[], file: string | undefined): string | undefined {
	return text(pages.find((page) => page.file === file)?.fields.title);
}

function words(name: string): string {
	const plain = name.replace(/[-_]+/g, " ");
	return plain.charAt(0).toUpperCase() + plain.slice(1);
}
