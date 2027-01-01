import type { ResolvedConfig } from "./config";
import type { Diagnostic } from "./diagnostics";
import type { NativeEngine } from "./native";
import { WHOLE_SITE, flatten } from "./nav";
import { outlineNavigation } from "./outline";
import { pageRoute } from "./routes";
import { isClear, nearest, renamed } from "./suggest";
import type { Category, NavEntry, NavItem, Navigation, Page } from "./types";

export type NavSource = Pick<NativeEngine, "navigation" | "page">;
type NavOptions = Pick<ResolvedConfig, "nav" | "base" | "languages" | "file" | "content" | "outline">;
type Report = (problem: Pick<Diagnostic, "code" | "message" | "near" | "hint" | "fix">) => void;

/** Where the pages go that `nav` does not name. */
const REST = "...";
const OUTSIDE = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** The folders as navigation, rearranged by `nav` in the config. */
export function siteNavigation(engine: NavSource, config: NavOptions, problems: Diagnostic[] = []): Navigation {
	const { outline } = config;
	const items = outline && !config.nav ? outlineNavigation(engine, { ...config, outline }, problems) : [];
	if (items.length > 0) {
		return { categories: [], sidebars: { [WHOLE_SITE]: items } };
	}
	const navigation = JSON.parse(engine.navigation()) as Navigation;
	if (!config.nav) {
		return navigation;
	}
	const report: Report = (problem) => problems.push({ level: "warning", file: config.file, ...problem });
	const whole = navigation.sidebars[WHOLE_SITE];
	if (Array.isArray(config.nav)) {
		const items = new Arrangement("", whole ?? joined(navigation, config.base), engine, config, report).arrange(config.nav);
		return { categories: [], sidebars: { [WHOLE_SITE]: items } };
	}
	for (const [id, entries] of Object.entries(config.nav)) {
		const folder = whole?.find((item) => item.type === "group" && sectionId(item, config.base) === id);
		if (folder?.type === "group") {
			folder.items = new Arrangement(id, folder.items, engine, config, report).arrange(entries);
			continue;
		}
		const items = navigation.sidebars[id];
		if (items) {
			const arranged = new Arrangement(id, items, engine, config, report).arrange(entries);
			navigation.sidebars[id] = arranged;
			navigation.categories = navigation.categories.map((category) => (category.id === id ? withFirstPage(category, arranged, config.base) : category));
			continue;
		}
		const sections = whole ? whole.map((item) => sectionId(item, config.base)) : Object.keys(navigation.sidebars);
		const known = nearest(id, sections);
		const hint = known ? `Did you mean "${known}"?` : "Use the name of a folder directly in your content folder, without its number";
		report({ code: "nav/unknown-section", message: `nav has the section "${id}", which does not exist`, near: id, hint, fix: renamed(id, known, sections) });
	}
	return navigation;
}

/** The sections as groups of one sidebar. A section without a page of its own only has a name there. */
function joined({ categories, sidebars }: Navigation, base: string): NavItem[] {
	return categories.map(({ id, title, href }) => ({ type: "group", label: title, href: href === `${base}${id}/` ? href : undefined, items: sidebars[id] ?? [] }));
}

/** The same as JSON, which is there at once when nothing rearranges it. */
export function siteNavigationJson(engine: NavSource, config: NavOptions): string {
	return config.nav || config.outline ? JSON.stringify(siteNavigation(engine, config)) : engine.navigation();
}

/** Mistakes in `nav`. The other languages have the same pages, so only the main one is looked at. */
export function navProblems({ engine, config, original, checkout }: { engine: NavSource; config: NavOptions; original?: unknown; checkout?: unknown }): Diagnostic[] {
	const problems: Diagnostic[] = [];
	if ((config.nav || config.outline) && !original && !checkout) {
		siteNavigation(engine, config, problems);
	}
	return problems;
}

/** The folder in the content folder that a page or group belongs to, as it is in addresses. */
function sectionId(item: NavItem, base: string): string {
	const href = item.href ?? flatten([item])[0]?.href ?? "";
	return href.slice(base.length).split("/")[0] ?? "";
}

/** A section without a page of its own opens at the first page of its sidebar. */
function withFirstPage(category: Category, items: NavItem[], base: string): Category {
	const first = category.href !== `${base}${category.id}/` ? flatten(items)[0] : undefined;
	return first ? { ...category, href: first.href } : category;
}

/** One sidebar in the making: named pages are taken out of the folders, and what stays behind is the rest. */
class Arrangement {
	private taken = new Map<string, NavItem>();
	private used = new Set<string>();
	/** The address of every page and folder as it was before anything moved. */
	private addresses = new Map<NavItem, string>();
	private section: string;

	constructor(
		/** Folder of the section, or nothing for the whole site. */
		private id: string,
		private rest: NavItem[],
		private engine: NavSource,
		private config: NavOptions,
		private report: Report,
	) {
		this.section = id ? `/${id}/` : "/";
		this.remember(rest, 0);
	}

	arrange(entries: NavEntry[]): NavItem[] {
		const routes = [...new Set(references(entries).map((entry) => this.route(entry)))];
		for (const route of routes.sort((a, b) => b.length - a.length)) {
			const item = this.take(this.rest, route);
			if (item) {
				this.taken.set(route, item);
			}
		}
		this.rest = withoutEmpty(this.rest);
		const items = this.items(entries);
		return [...items, ...this.takeRest()];
	}

	private items(entries: NavEntry[]): NavItem[] {
		return entries.flatMap((entry): NavItem[] => {
			if (typeof entry === "string") {
				return entry === REST ? this.takeRest() : this.page(entry);
			}
			const { icon, badge } = entry;
			const label = this.label(entry.label);
			if (entry.items) {
				const items = this.items(entry.items);
				return items.length > 0 ? [{ type: "group", label, icon, badge, collapsed: entry.collapsed, items }] : [];
			}
			if (OUTSIDE.test(entry.href)) {
				return [{ type: "link", title: label, href: entry.href, icon, badge, elsewhere: true }];
			}
			return this.page(entry.href).map((item) => {
				const marks = { icon: icon ?? item.icon, badge: badge ?? item.badge };
				return item.type === "link" ? { ...item, ...marks, title: label } : { ...item, ...marks, label };
			});
		});
	}

	private page(entry: string): NavItem[] {
		const route = this.route(entry);
		if (this.used.has(route)) {
			this.report({ code: "nav/twice", message: `nav has the page ${entry} twice in ${this.section}, and shows only the first`, near: entry });
			return [];
		}
		this.used.add(route);
		const item = this.taken.get(route);
		if (item) {
			return withoutEmpty([item]);
		}
		const json = this.engine.page(route);
		if (json) {
			return [this.link(JSON.parse(json) as Page)];
		}
		const known = nearest(route, this.addresses.values());
		const short = known?.slice(this.section.length, -1);
		const fix = short && known && isClear(route, known, this.addresses.values()) ? [{ find: entry, replace: short }] : undefined;
		const hint = known ? `Did you mean "${short}"?` : `Write the path from ${this.section}, or from your content folder with a / in front`;
		this.report({ code: "nav/missing-page", message: `nav has the page ${entry}, which does not exist`, near: entry, hint, fix });
		return [];
	}

	/** A page that is not in this sidebar by itself: one of another section, or one with `sidebar: false`. */
	private link({ route, title, frontmatter, draft }: Page): NavItem {
		const { sidebarLabel, icon, badge } = frontmatter;
		return {
			type: "link",
			title: typeof sidebarLabel === "string" ? sidebarLabel : title,
			href: `${this.config.base}${route.slice(1)}`,
			icon: typeof icon === "string" ? icon : undefined,
			badge,
			draft,
			elsewhere: !route.startsWith(this.section),
		};
	}

	private takeRest(): NavItem[] {
		const items = this.rest;
		this.rest = [];
		return items;
	}

	private take(items: NavItem[], route: string): NavItem | undefined {
		for (const [i, item] of items.entries()) {
			if (this.addresses.get(item) === route) {
				items.splice(i, 1);
				return item;
			}
			const inside = item.type === "group" ? this.take(item.items, route) : undefined;
			if (inside) {
				return inside;
			}
		}
		return undefined;
	}

	/** A folder without a page of its own has the address that its pages start with. */
	private remember(items: NavItem[], depth: number): void {
		for (const item of items) {
			const href = this.local(item.href ?? flatten([item])[0]?.href ?? "");
			this.addresses.set(item, item.href ? href : `/${href.split("/").slice(1, depth + (this.id ? 3 : 2)).join("/")}/`);
			if (item.type === "group") {
				this.remember(item.items, depth + 1);
			}
		}
	}

	private local(href: string): string {
		return `/${href.slice(this.config.base.length)}`;
	}

	/** The address for a path such as "install", "02-install.md" or "/reference/config.md". */
	private route(entry: string): string {
		return pageRoute(entry.startsWith("/") ? entry : this.section + entry.replace(/^\.\//, ""));
	}

	private label(label: string | Record<string, string>): string {
		return typeof label === "string" ? label : (label[this.config.languages[0]?.code ?? ""] ?? Object.values(label)[0] ?? "");
	}
}

/** Every page that `nav` names, at any depth. */
function references(entries: NavEntry[]): string[] {
	return entries.flatMap((entry) => {
		if (typeof entry === "string") {
			return entry === REST ? [] : [entry];
		}
		if (entry.items) {
			return references(entry.items);
		}
		return OUTSIDE.test(entry.href) ? [] : [entry.href];
	});
}

/** Without the folders of which every page was taken. One that has a page itself becomes a link. */
function withoutEmpty(items: NavItem[]): NavItem[] {
	return items.flatMap((item): NavItem[] => {
		if (item.type === "link") {
			return [item];
		}
		const inside = withoutEmpty(item.items);
		if (inside.length > 0) {
			return [{ ...item, items: inside }];
		}
		const { label, href, icon, badge } = item;
		return href ? [{ type: "link", title: label, href, icon, badge }] : [];
	});
}
