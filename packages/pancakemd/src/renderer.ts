import { adopt, adoptDirective, adoptIcon, guessed, unwrapped } from "./adopted";
import { LAYOUT_PARTS } from "./components";
import { type Translate, translator } from "./i18n/text";
import { errorDiagnostic, uniqueDiagnostics } from "./diagnostics";
import { Html, escape, renderComponent, renderWith } from "./jsx-runtime";
import { RenderedSidebar, SLOT, WHOLE_SITE, flatten, readingOrder } from "./nav";
import type { PageWriter } from "./native";
import { LARGE_SIDEBAR } from "./page-files";
import { hashedName } from "./publish/names";
import type { Registry } from "./registry";
import { type More, SplitSidebar } from "./split-sidebar";
import { nearest, renamed } from "./suggest";
import type { PageLinks } from "./versions/links";
import type { Diagnostic, Fragment, Navigation, NavItem, Neighbour, Page, Post, RenderContext, SiteInfo, Slot, LanguageLink, LayoutProps, VersionLink } from "./types";

/** What the pages of one language and version share. */
export interface RenderEdition {
	site: SiteInfo;
	nav: Navigation;
	/** Folder in the content folder, such as "nl/". */
	folder: string;
	/** Every page with a date. */
	posts: Post[];
	/** Only in a build. */
	writer?: { id: number; sidebar: string };
}

/** Stands in the page where the sidebar goes. Random, so that content cannot contain it by accident. */
export function sidebarMark(): string {
	return `<!--pancakemd-sidebar-${crypto.randomUUID()}-->`;
}

/** Stands in the links of a large sidebar for the address, which differs per page. */
const MORE_HREF = "#pc-more";

/** The engine puts a number between two of these where it left out a text that no component changes. */
const HELD = "\u{2}";

/**
 * Default components for which the same text always gives the same HTML, with the ones they use. The pages of an API
 * repeat the fields of an object again and again.
 */
const REPEATED: Record<string, string[]> = { Fields: ["Fields", "Field", "Icon"] };
/** A longer text is not kept, and neither is anything after this many characters together. */
const LONGEST_REPEATED = 100_000;
const MOST_REPEATED = 20_000_000;

/** Default components that read the text and the code around them. */
const READS_PAGE = new Set(["Try"]);

/** Characters of HTML that are surely on the first screen, with the addresses of a picture in all its sizes. */
const FIRST_SCREEN = 2000;

/** Characters of text that leave room for the picture after them on the first screen, also below a heading. */
const FIRST_TEXT = 350;

const BLOCK = /<(?:address|article|aside|blockquote|details|div|dl|figure|footer|form|h[1-6]|header|hr|nav|ol|p|pre|section|table|ul)\b/;

/** Parts without a box of their own on the page. */
const UNMARKED = new Set(["Layout", "Head", "Meta"]);

type Around = Pick<LayoutProps, "trail" | "prev" | "next">;

interface Document {
	/** With a mark in the places where the sidebar goes. */
	html: string;
	sidebar?: RenderedSidebar | SplitSidebar;
	href: string;
	held?: number;
	/** HTML that is not in the page yet, but needs styles or a script. */
	later?: string;
}

/** The number by which the page writer knows the texts that the page came without. */
type HeldPage = Page & { held?: number };

interface Options {
	/** Adds the scripts, styles and sidebar to pages. Not in dev, where every page has all of them. */
	writer?: PageWriter;
	/** Writes the list of a large section, which its pages share, and gives its address. */
	publish?: (html: string) => string;
	/** One with other components for the same edition. What does not depend on those is taken over from it. */
	before?: Renderer;
	/** The pages were not written for PancakeMD, so their icons can be of another set. */
	isLoose?: boolean;
}

export class Renderer {
	private site: SiteInfo;
	private nav: Navigation;
	private sidebars = new Map<string, RenderedSidebar | SplitSidebar>();
	private inSidebars = new Map<string, string>();
	/** Names of the components in each sidebar. Only known in dev. */
	private inSidebar = new Map<string, Set<string>>();
	private publish?: (html: string) => string;
	private before?: Renderer;
	private around = new Map<string, Around>();
	private t: Translate;
	private writer?: PageWriter;
	/** What the theme makes once for all pages, by name. */
	private made = new Map<string, Html>();
	private share?: (html: Html) => Html;
	/** Puts the texts back in HTML of the page that is being rendered. Only in a build. */
	private fill?: (html: string) => string;
	/** The content of that page while it still lacks them. */
	private unfilled?: Fragment;
	private isLoose: boolean;
	private sidebarMark: string;
	private problems: Diagnostic[] = [];
	private seenProblems = 0;
	/** The known name closest to an unknown one. */
	private guesses = new Map<string, string | undefined>();
	/** What components in `REPEATED` made, by name and text. */
	private repeated = new Map<string, Html>();
	private repeatedSize = 0;
	/** Pictures for shared links as SVG, by path in the published folder. */
	private cards = new Map<string, string>();
	private siteCard?: string;
	private positions?: Map<string, number>;

	constructor(
		private registry: Registry,
		private edition: RenderEdition,
		private links: (route: string) => PageLinks,
		{ writer, publish, before, isLoose = false }: Options = {},
	) {
		this.isLoose = isLoose;
		this.publish = publish;
		this.before = before;
		const { site, nav } = edition;
		this.site = site;
		this.nav = nav;
		this.writer = writer;
		this.share = writer && ((html) => new Html(writer.share(html.value)));
		this.sidebarMark = edition.writer?.sidebar ?? sidebarMark();
		this.t = translator(site.text, site.language.code);
		if (before) {
			this.around = before.around;
			return;
		}
		const pages = readingOrder(nav);
		for (const { href, trail, prev, next } of pages) {
			this.around.set(href, { trail, prev, next });
		}
		if (!this.around.has(site.base)) {
			this.around.set(site.base, { trail: [], next: pages[0] && { title: pages[0].title, href: pages[0].href } });
		}
	}

	takeCards(): Map<string, string> {
		const cards = this.cards;
		this.cards = new Map();
		return cards;
	}

	/** Where the picture for shared links of a rendered page goes in the published folder. */
	cardPath({ card }: Page): string | undefined {
		return card?.slice(this.site.base.length);
	}

	/**
	 * What was reported since the last time this was asked. Undefined when the next build has to render the page again
	 * to know it: only a problem with a line is about the content of that page alone.
	 */
	newWarnings(): Diagnostic[] | undefined {
		const from = this.seenProblems;
		this.seenProblems = this.problems.length;
		if (this.seenProblems === from) {
			return [];
		}
		const list = this.problems.slice(from);
		const isOwn = list.length > 0 && list.every(({ level, line }) => level === "warning" && line !== undefined);
		return isOwn ? list : undefined;
	}

	takeProblems(): Diagnostic[] {
		this.seenProblems = 0;
		const list = uniqueDiagnostics(this.problems);
		this.problems = [];
		return list;
	}

	renderPage(page: Page): string {
		const { html, sidebar, href, later, held } = this.document(page);
		if (this.writer) {
			return this.writer.text(html, sidebar?.bytes(href) ?? [], later, held);
		}
		return `<!doctype html>${html.split(this.sidebarMark).join(sidebar?.html(href) ?? "")}`;
	}

	/** Leaves the page to the threads that write. Those report a page that they cannot write at the end. */
	writePage(page: Page): void {
		const { html, sidebar, href, later, held } = this.document(page);
		this.writer?.write(`${page.route.slice(1)}index.html`, html, sidebar?.bytes(href) ?? [], later, held);
	}

	private document(page: HeldPage): Document {
		const { held, body } = page;
		const { writer } = this;
		this.fill = writer && ((text) => (text.includes(HELD) ? writer.fill(text, held) : text));
		this.unfilled = held === undefined ? undefined : body;
		if (this.unfilled && this.registry.own.size > 0) {
			Object.defineProperty(page, "body", { get: () => this.fillBody(body) });
		}
		if (WHOLE_SITE in this.nav.sidebars && page.route !== "/404/") {
			page.category = WHOLE_SITE;
		}
		const context: RenderContext = {
			site: this.site,
			page,
			t: this.t,
			data: this.registry.data,
			warn: (message, hint) => this.warn(page.source, message, hint),
			render: (fragment) => this.fragment(fragment, context),
		};
		const { versions, languages } = this.links(page.route);
		page.file ??= page.fallback ? page.source : this.edition.folder + page.source;
		page.posts = postsOf(page.posts, this.edition.posts);
		page.canonical = canonical(page, versions, languages);
		page.card = this.card(page, context);
		for (const list of Object.values(page.lists ?? {})) {
			list.sort((a, b) => this.position(a.href) - this.position(b.href));
		}
		const content = new Html(firstImagesNow(this.fragment(body, context).compact, this.fill));
		for (const heading of page.headings) {
			heading.labelHtml = heading.label && withoutLinks(this.fragment(heading.label, context));
		}
		const href = withBase(this.site.base, page.route);
		const around = this.around.get(href) ?? { trail: page.blog ? [page.blog] : [] };
		const sidebar = this.sidebar(page, context);
		const props: LayoutProps = {
			site: this.site,
			page,
			content,
			sidebar: new Html(sidebar ? this.sidebarMark : ""),
			categories: this.nav.categories,
			versions,
			languages,
			...around,
		};
		if (sidebar && this.registry.slots.has("Sidebar")) {
			props.sidebar = this.aroundSidebar(props, context);
		}
		const layout = this.component("Layout", props, context);
		if (page.fallback) {
			this.problems = this.problems.filter(({ file }) => file !== page.source);
		}
		this.fill = undefined;
		const isShown = sidebar !== undefined && layout.compact.includes(this.sidebarMark);
		return {
			html: layout.compact,
			sidebar: isShown ? sidebar : undefined,
			href,
			later: isShown ? this.filesFor(sidebar, page.category ?? "") : undefined,
			held,
		};
	}

	/** Puts the texts back in what components read about the page. */
	private fillBody(body: Fragment): Fragment {
		const isDone = !this.unfilled;
		this.unfilled = undefined;
		return isDone ? body : this.filled(body);
	}

	private filled(fragment: Fragment): Fragment {
		fragment.html = this.fill?.(fragment.html) ?? fragment.html;
		for (const { props, children } of fragment.slots ?? []) {
			for (const key of ["html", "code"]) {
				props[key] = typeof props[key] === "string" ? this.fill?.(props[key]) : props[key];
			}
			children && this.filled(children);
		}
		return fragment;
	}

	/** What in the sidebar of a section needs styles or a script. The sidebar is not in the page yet when its files are added. */
	private filesFor(sidebar: RenderedSidebar | SplitSidebar, category: string): string {
		let needs = this.inSidebars.get(category);
		if (needs === undefined) {
			needs = (sidebar instanceof SplitSidebar ? LARGE_SIDEBAR : "") + (this.nav.sidebars[category]?.some(hasBadge) ? ' class="pc-badge"' : "");
			this.inSidebars.set(category, needs);
		}
		return needs;
	}

	/** Where a page stands in the sidebars, with what is in none of them at the end. */
	private position(href: string): number {
		this.positions ??= new Map(Object.values(this.nav.sidebars).flatMap((items) => flatten(items)).map((page, i) => [page.href, i]));
		return this.positions.get(href) ?? this.positions.size;
	}

	/** The sidebar itself is rendered once for a section, and what a site puts around it for every page. */
	private aroundSidebar(props: LayoutProps, context: RenderContext): Html {
		const components = new Map([["Sidebar", () => props.sidebar]]);
		const failed = (name: string, error: unknown) => this.failure(name, error, context);
		return renderWith({ components, slots: this.registry.slots, context, failed, fill: this.fill }, () => renderComponent("Sidebar", props));
	}

	private card(page: Page, context: RenderContext): string | undefined {
		const { cards, title, description, base } = this.site;
		if (!cards || page.frontmatter.image) {
			return undefined;
		}
		const isSite = !cards.each || page.route === "/" || page.route === "/404/";
		if (isSite && this.siteCard) {
			return this.siteCard;
		}
		const section = this.nav.categories.find(({ id }) => id === page.category)?.title;
		const own = { page, title: page.title, section, description: page.description ?? page.excerpt ?? undefined };
		const { accent } = cards;
		const svg = this.component("SocialCard", { ...(isSite ? { title, description } : own), accent, site: this.site }, context).value;
		const path = hashedName("social", ".png", svg);
		this.cards.set(path, svg);
		this.siteCard = isSite ? `${base}${path}` : this.siteCard;
		return `${base}${path}`;
	}

	fragment(fragment: Fragment, context: RenderContext): Html {
		const slots = fragment.slots;
		if (!slots?.length) {
			return new Html(fragment.html);
		}
		const parts = fragment.html.split(SLOT);
		let out = parts[0] ?? "";
		for (let i = 0; i < slots.length; i++) {
			out += this.slot(slots[i] as Slot, context).compact + (parts[i + 1] ?? "");
		}
		return new Html(out);
	}

	private warn(file: string, message: string, hint?: string, line?: number): void {
		this.problems.push({ level: "warning", code: "component/usage", message, file, line, hint });
	}

	private slot(slot: Slot, context: RenderContext): Html {
		const warn = (message: string, hint?: string) =>
			this.warn(slot.file ?? context.page.source, message, hint, slot.line);
		const has = (name: string) => this.registry.components.has(name);
		if (this.isLoose) {
			adoptIcon(slot);
			adoptDirective(slot, (name) => name in this.registry.directives || has(pascalCase(name)));
			slot.children?.slots?.forEach(adoptIcon);
			if (slot.name === "Icon" && slot.props.name === undefined) {
				return new Html("");
			}
		}
		adopt(slot, has);
		slot.children?.slots?.forEach((child) => adopt(child, has));
		const name = this.componentName(slot);
		const { site, page, t, data, render, parent } = context;
		const around: RenderContext = { site, page, t, data, warn: context.warn, render, slot: context.slot, parent: slot };
		const children = slot.children ? this.fragment(slot.children, around) : undefined;
		const isPart = LAYOUT_PARTS.has(name);
		const content = has(name) ? undefined : unwrapped(slot, children?.compact);
		if (content !== undefined) {
			return new Html(content);
		}
		if (isPart || !has(name)) {
			const guess = this.isLoose && !children?.compact.trim() && guessed(slot);
			if (guess) {
				return new Html(guess);
			}
			this.problems.push({ ...this.unusable(slot, isPart), ...place(slot, context) });
			return unknown(slot, children?.compact.trim(), slot.label && this.fragment(slot.label, context).compact, this.isLoose);
		}
		if (this.fill && (this.registry.own.has(name) || READS_PAGE.has(name))) {
			this.fillBody(context.page.body);
		}
		if (slot.rich) {
			// Kept in the slot, because a component such as Tabs reads the attributes of what is inside it.
			slot.props = this.withElements(slot.props, context) as Slot["props"];
			slot.rich = false;
		}
		const props: Record<string, unknown> = { ...slot.props, children };
		if (slot.label) {
			props.labelHtml = this.fragment(slot.label, context);
		}
		const target = context.page.references?.[String(slot.props.to)];
		if (target) {
			props.target = target;
		}
		const inside: RenderContext = { site, page, t, data, warn, render, slot, parent };
		const key = children && slot.label === undefined ? this.repeatKey(name, slot, children.compact) : undefined;
		if (key === undefined) {
			return this.component(name, props, inside);
		}
		const known = this.repeated.get(key);
		if (known) {
			return known;
		}
		const problems = this.problems.length;
		const html = this.component(name, props, inside);
		if (this.problems.length === problems && this.repeatedSize < MOST_REPEATED) {
			this.repeated.set(key, html);
			this.repeatedSize += key.length + html.compact.length;
		}
		return html;
	}

	/** Undefined when the HTML can be different the next time. */
	private repeatKey(name: string, slot: Slot, children: string): string | undefined {
		const uses = REPEATED[name];
		if (!uses || children.length > LONGEST_REPEATED || children.includes(HELD) || uses.some((used) => this.registry.own.has(used))) {
			return undefined;
		}
		return `${name}${JSON.stringify(slot.props)}${children}`;
	}

	/** Attributes with the elements in them rendered, also those inside lists and objects. */
	private withElements(value: unknown, context: RenderContext): unknown {
		if (typeof value !== "object" || value === null) {
			return value;
		}
		if (Array.isArray(value)) {
			return value.map((item) => this.withElements(item, context));
		}
		if ("$fragment" in value) {
			return this.fragment(value.$fragment as Fragment, context);
		}
		return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.withElements(item, context)]));
	}

	/** Adds the names of the components inside it to `used`, in dev. */
	private component(name: string, props: object, context: RenderContext, used?: Set<string>): Html {
		const failed = (failing: string, error: unknown) => this.failure(failing, error, context);
		const mark = (inside: string, html: Html) => {
			used?.add(inside);
			return markComponent(inside, html);
		};
		const finished = this.site.dev ? mark : undefined;
		const slots = name === "Sidebar" ? undefined : this.registry.slots;
		const { made, share, fill } = this;
		const rendering = { components: this.registry.components, slots, context, failed, finished, fill, made, share };
		return renderWith(rendering, () => renderComponent(name, props));
	}

	/** Keeps the rest of the page, so one mistake does not hide the others. */
	private failure(name: string, error: unknown, context: RenderContext): Html {
		const problem = errorDiagnostic(error, "component/failed", `${name} failed in ${context.page.source}: `);
		this.problems.push(problem.file ? problem : { ...problem, ...place(context.slot, context) });
		const box = `<div data-pc-error="${escape(name)}">${escape(name)} could not be shown</div>`;
		return new Html(name === "Layout" ? `<html><body>${box}</body></html>` : box);
	}

	private unusable(slot: Slot, isPart: boolean): Diagnostic {
		if (isPart) {
			const message = `${slot.name} is part of the page layout and cannot be used in content`;
			return { level: "warning", code: "component/layout-part", message };
		}
		const isDirective = slot.kind === "directive";
		const known = this.meant(slot.name, isDirective);
		const names = this.names(isDirective);
		return {
			level: "warning",
			code: `${slot.kind}/unknown`,
			message: `unknown ${slot.kind} "${slot.name}"`,
			hint: known ? `Did you mean ${isDirective ? `:${known}` : `<${known}>`}?` : howToDefine(slot, isDirective),
			fix: renamed(slot.name, known, names, (name) => `${isDirective ? ":" : "<"}${name}`),
		};
	}

	/** A site that uses its own names for something writes them on many pages. */
	private meant(name: string, isDirective: boolean): string | undefined {
		const key = `${isDirective ? ":" : ""}${name}`;
		if (!this.guesses.has(key)) {
			this.guesses.set(key, nearest(name, this.names(isDirective)));
		}
		return this.guesses.get(key);
	}

	/** Everything that works in content. */
	private names(isDirective: boolean): string[] {
		const { components, directives } = this.registry;
		const own = [...components.keys()].filter((component) => !LAYOUT_PARTS.has(component));
		return isDirective ? [...new Set([...Object.keys(directives), ...own.map(kebabCase)])] : own;
	}

	private componentName(slot: Slot): string {
		if (slot.kind === "code") {
			return this.registry.components.has(slot.name) ? slot.name : "Code";
		}
		if (slot.kind === "directive") {
			return this.registry.directives[slot.name] ?? pascalCase(slot.name);
		}
		return slot.name;
	}

	/** Rendered once, because every page of a large section has them with another address. */
	private moreLinks(context: RenderContext, used: Set<string>): More {
		const render = (direction: string) => this.component("SidebarMore", { direction, href: MORE_HREF }, context, used).value.split(MORE_HREF);
		const links = { before: render("before"), after: render("after") };
		return (direction, href) => links[direction].join(href);
	}

	/** The sidebar from before, when it has none of the user's components. With thousands of pages it takes long to render. */
	private sameSidebar(category: string): RenderedSidebar | SplitSidebar | undefined {
		const used = this.before?.inSidebar.get(category);
		const isSame = used && used.size > 0 && used.isDisjointFrom(this.registry.own);
		return isSame ? this.before?.sidebars.get(category) : undefined;
	}

	private sidebar(page: Page, context: RenderContext): RenderedSidebar | SplitSidebar | undefined {
		const items = page.category ? this.nav.sidebars[page.category] : undefined;
		if (!items || !page.category) {
			return undefined;
		}
		let sidebar = this.sidebars.get(page.category) ?? this.sameSidebar(page.category);
		if (!sidebar) {
			const used = new Set<string>();
			const known = this.problems.length;
			const html = this.component("Sidebar", { items }, context, used).value;
			const split = this.publish && SplitSidebar.of(html, items, this.publish, this.moreLinks(context, used));
			if (this.problems.length === known) {
				this.inSidebar.set(page.category, used);
			}
			sidebar = split ?? (html ? new RenderedSidebar(html, items) : undefined);
		}
		if (sidebar) {
			this.sidebars.set(page.category, sidebar);
		}
		return sidebar;
	}
}

function hasBadge(item: NavItem): boolean {
	return Boolean(item.badge) || (item.type === "group" ? item.items.some(hasBadge) : Boolean(item.draft));
}

function howToDefine({ name, written }: Slot, isDirective: boolean): string {
	const file = `components/${pascalCase(name)}.tsx`;
	const isInline = isDirective && written && !written.startsWith("::");
	return isInline ? `Write \\:${name} if it is plain text, or make the component ${file}` : `To make this component, add ${file}`;
}

/** Shows what the reader would otherwise miss: the content, or the text as it was written. A block cannot go inside a paragraph. */
function unknown(slot: Slot, content?: string, title = escape(String(slot.props.label ?? "")), isLoose = false): Html {
	const { name, kind, props, written } = slot;
	const tag = (element: string, inner: string) => new Html(`<${element} data-pc-unknown="${escape(name)}">${inner}</${element}>`);
	if (!content && isLoose && kind === "component") {
		return new Html("");
	}
	if (!content) {
		const text = written ?? (kind === "directive" ? `:::${name}` : `<${name}>`);
		return tag(text.startsWith("::") ? "p" : "span", escape(text));
	}
	if (!BLOCK.test(content)) {
		return tag("span", content);
	}
	return tag("div", `${title && `<p>${title}</p>`}${content}`);
}

/** For text that goes inside another link, such as an entry in the table of contents. */
function withoutLinks(html: Html): Html {
	return new Html(html.compact.replace(/<\/?a\b[^>]*>/g, ""));
}

/**
 * Pictures wait until the reader comes near them. Those at the top of the page are on the first screen, so there waiting
 * only costs time. A component gives a picture that belongs to the first one a high priority itself.
 */
function firstImagesNow(html: string, fill = (text: string) => text): string {
	const place = html.indexOf("<img ");
	if (place < 0 || place > FIRST_SCREEN) {
		return html;
	}
	const before = fill(html.slice(0, place));
	if (before.length > FIRST_SCREEN || (before.includes("<h2") && before.replace(/<[^>]*>/g, "").length > FIRST_TEXT)) {
		return html;
	}
	html = fill(html);
	const at = before.length;
	const heading = html.indexOf("<h2", at);
	const end = heading < 0 ? html.length : heading;
	const top = html.slice(0, end);
	const pair = THEME_PAIR.exec(top);
	if (pair && pair.index <= at) {
		return top.replace(pair[0], () => shownNow(pair[0])) + html.slice(end);
	}
	const now = top.replace(/<img [^>]*>/g, (tag, place: number) => {
		const isUrgent = tag.includes(' fetchpriority="high"');
		if ((place > at && !isUrgent) || tag.includes("pc-only-")) {
			return tag;
		}
		return tag.replace(' loading="lazy"', isUrgent ? "" : ' fetchpriority="high"');
	});
	return now + html.slice(end);
}

/** A picture for the light theme with the one for the dark theme after it. */
const THEME_PAIR = /(?:<picture><source[^>]*>)?<img [^>]*pc-only-light[^>]*>(?:<\/picture>)?(?:<picture><source[^>]*>)?<img [^>]*pc-only-dark[^>]*>(?:<\/picture>)?/;

/** Stops the picture that shows from waiting. Which one that is, only the page itself knows. */
const STOP_WAITING = `<script>((p,t)=>{let i=p.querySelector((t?t=="dark":matchMedia("(prefers-color-scheme:dark)").matches)?".pc-only-dark":".pc-only-light");if(i)i.loading="eager"})(document.currentScript.parentElement,document.documentElement.dataset.pcTheme)</script>`;

/** The browser finds the picture for the theme of the system before it runs any script. */
function shownNow(pair: string): string {
	const links = ["light", "dark"].map((theme, i) => {
		const part = pair.split(/(?=<picture>|(?<!<source[^>]*>)<img )/)[i] ?? "";
		const value = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(part)?.[1];
		const srcset = value("srcset");
		const address = srcset ? `imagesrcset="${srcset}" imagesizes="${value("sizes")?.replace("auto, ", "")}" type="image/webp"` : `href="${value("src")}"`;
		return `<link rel="preload" as="image" ${address} media="(prefers-color-scheme:${theme})" fetchpriority="high">`;
	});
	return links.join("") + pair + STOP_WAITING;
}

export function withBase(base: string, route: string): string {
	return `${base.replace(/\/$/, "")}${route}`;
}

/** An old page points to the same page of today, and a page without translation to the original. */
function canonical(page: Page, versions: VersionLink[], languages: LanguageLink[]): string | undefined {
	const today = versions.find(({ status }) => status === "current");
	if (today && !today.current && today.exists) {
		return today.href;
	}
	return page.fallback ? languages.find(({ translated }) => translated)?.href : undefined;
}

function place(slot: Slot | undefined, context: RenderContext): Pick<Diagnostic, "file" | "line"> {
	return { file: slot?.file ?? context.page.source, line: slot?.line };
}

/** Lets the dev toolbar find the component behind a part of the page. */
function markComponent(name: string, html: Html): Html {
	const tag = UNMARKED.has(name) ? null : /^\s*<[a-z][\w-]*/.exec(html.value);
	return tag ? new Html(`${tag[0]} data-pc-component="${escape(name)}"${html.value.slice(tag[0].length)}`) : html;
}

function kebabCase(name: string): string {
	return name.replace(/(?<=[a-z0-9])[A-Z]/g, (letter) => `-${letter}`).toLowerCase();
}

function pascalCase(name: string): string {
	return name.replace(/(?:^|[-_])(\w)/g, (_match, letter: string) => letter.toUpperCase());
}

/** The engine writes only which posts a page shows, as the pages of a large blog all have a list of them. */
function postsOf(shown: unknown, posts: Post[]): Post[] | undefined {
	if (Array.isArray(shown)) {
		return shown.flatMap((place) => (typeof place === "number" ? (posts[place] ?? []) : place));
	}
	return shown ? [...posts] : undefined;
}
