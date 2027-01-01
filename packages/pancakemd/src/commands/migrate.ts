import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileLink, linkedFolder } from "../file-link";
import { REQUIREMENT, banner, color, heading, info, nextSteps, pathText, plural, success, wrap } from "../log";
import { displayPath } from "../paths";
import type { Diagnostic } from "../types";
import { check } from "./check";
import { type Move, docusaurusPosts, materialPosts, readAuthors, writeAuthors } from "./migrate/blog";
import { readPage, titleOf, writePage } from "./migrate/frontmatter";
import { newIcon } from "./migrate/icons";
import { type Context, convert, newLink } from "./migrate/markdown";
import { type Folder, type OldNav, applyNav, folderOf, isIndex, withoutNumber } from "./migrate/order";
import { readOldSite } from "./migrate/tools";
import { Notes, type OldSite, type Page, headTags, list, record, text } from "./migrate/types";
import { projectFile } from "./starter.js";

const PAGE = /\.mdx?$/;

export interface Migration {
	out: string;
	pages: number;
	notes: Notes;
	problems: Diagnostic[];
}

/** Makes a PancakeMD project from a site of another tool. The old folder is only read. */
export async function migrate(from: string, to: string | undefined, options: { quiet?: boolean } = {}): Promise<Migration> {
	const notes = new Notes();
	const site = await readOldSite(from, notes);
	if (!existsSync(site.pages)) {
		throw new Error(`${site.name} has its pages in ${displayPath(site.pages)}, but that folder does not exist`);
	}
	const out = resolve(to ?? `${resolve(from)}-pancakemd`);
	const isInside = !relative(site.pages, out).startsWith("..");
	if (out === site.root || isInside) {
		throw new Error("The new site needs a folder of its own, because the old one stays as it is");
	}
	if (existsSync(out) && readdirSync(out).length > 0) {
		throw new Error(`${displayPath(out)} is not empty. Choose another folder: pancakemd migrate ${from} new-docs`);
	}

	const parts = [site, ...(site.more ?? [])].map((part) => readPart(part, notes));
	followOriginals(parts);
	const places = new Map(parts.flatMap(({ site: { pages, place }, pages: all, renames }) => [...all.map(({ file }) => file), ...renames.keys()].map((file): [string, string] => [join(pages, file), posix.join(place, renames.get(file) ?? file)])));
	const addresses = new Map(parts.flatMap(({ moved }) => [...moved]));
	const extra = new Map<string, string>();
	for (const part of parts) {
		writePart(part, { site: part.site, notes, places, addresses, extra, files: new Set(part.pages.map(({ file }) => file)) }, out);
	}
	for (const dir of site.statics.filter((dir) => existsSync(dir))) {
		cpSync(dir, join(out, "content/public"), { recursive: true });
	}
	const authors = Object.assign({}, ...parts.map((part) => part.site.authors).filter((file) => file && existsSync(file)).map((file) => readAuthors(readFileSync(String(file), "utf8"))));
	if (Object.keys(authors).length > 0) {
		write(join(out, "content/data/authors.yml"), writeAuthors(authors));
	}
	const config = newConfig(site, { notes, extra }, parts.reduce<OldNav>((all, { nav }) => (Array.isArray(all) ? all : Array.isArray(nav) ? nav : { ...all, ...nav }), {}));
	for (const [place, body] of site.files ?? []) {
		write(join(out, place), body);
	}
	for (const [file, place] of extra) {
		copy(file, join(out, place));
	}
	write(join(out, "package.json"), projectFile(basename(out), REQUIREMENT));
	if (Object.keys(config).length > 0) {
		write(join(out, "pancakemd.config.json"), `${JSON.stringify({ $schema: "./node_modules/pancakemd/config.schema.json", ...config }, null, "\t")}\n`);
	}

	const problems = await check(out, { quiet: true });
	const result = { out, pages: parts.reduce((sum, { pages }) => sum + pages.length, 0), notes, problems };
	if (!options.quiet) {
		const written = (file: string) => {
			const part = parts.find(({ pages }) => pages.some((page) => page.file === file));
			return part ? join(out, "content", part.site.place, part.renames.get(file) ?? file) : join(site.pages, file);
		};
		report(result, site, written);
	}
	return result;
}

/** One folder of old pages, with everything that is known about it before a page is rewritten. */
interface Part {
	site: OldSite;
	pages: Page[];
	others: string[];
	renames: Map<string, string>;
	folders: Map<string, Folder>;
	nav: OldNav;
	/** Old addresses that differ from the new ones. */
	moved: Map<string, string>;
}

function readPart(site: OldSite, notes: Notes): Part {
	const { pages, others } = site.given ?? readFiles(site);
	const renames = site.given?.renames ?? new Map<string, string>();
	const moved = new Map<string, string>();
	const move = (page: Page, old: string) => {
		const next = addressOf(posix.join(site.place, renames.get(page.file) ?? page.file));
		if (old !== next) {
			page.changes.redirectFrom = old;
			moved.set(old, next);
		}
	};
	if (site.kind === "blog") {
		docusaurusPosts(pages, site, renames, move, notes);
	} else if (site.given) {
		for (const page of pages) {
			const old = site.given.addresses.get(page.file);
			if (old) {
				move(page, posix.join("/", site.place, old));
			}
		}
	} else {
		moveIndexes(pages, renames);
		keepAddresses(pages, site, renames, move);
	}
	const folders = readFolders(site, others);
	for (const page of pages) {
		changeFields(page, site, notes);
	}
	const posts = materialPosts(pages, site, move);
	const own = pages.filter(({ file }) => languageOf(file, site) === undefined && !site.given?.parts.has(file));
	const nav = site.kind ? {} : applyNav(site.nav(own), own, folders, site.place, renames);
	for (const post of posts) {
		delete post.changes.sidebar;
	}
	return { site, pages, others, renames, folders, nav, moved };
}

function languageOf(file: string, { translations = [] }: OldSite): string | undefined {
	return translations.find((code) => file.startsWith(`${code}/`));
}

/** Translated pages take the order of the original, because the old tools have it in one place. */
function followOriginals(parts: Part[]): void {
	const [main] = parts;
	const originals = new Map(main?.pages.map((page) => [page.file, page]));
	for (const { site, pages } of parts) {
		for (const { file, changes } of pages) {
			const language = languageOf(file, site);
			const original = language ? originals.get(file.slice(language.length + 1)) : site.kind === "translation" ? originals.get(file) : undefined;
			for (const field of ["order", "sidebar"]) {
				if (original && field in original.changes) {
					changes[field] = original.changes[field];
				}
			}
		}
	}
}

function writePart({ site, pages, others, renames, folders }: Part, context: Context, out: string): void {
	const content = join(out, "content", site.place);
	for (const page of pages) {
		page.body = (site.given ? "" : home(page)) + convert(page, context);
		const { image } = page.fields;
		if (renames.has(page.file) && text(image)) {
			page.changes.image = newLink(String(image), page, context);
		}
	}
	const added = site.kind === "translation" ? [] : nameFolders(folders, pages, renames);
	const hasPosts = pages.some(({ fields, changes }) => changes.date ?? fields.date);
	if (site.kind === "blog" && hasPosts && !pages.some(({ file }) => isIndex(renames.get(file) ?? file))) {
		added.push({ file: "index.md", head: "", fields: {}, changes: { title: "Blog" }, body: "::posts" });
	}
	for (const page of [...pages, ...added]) {
		write(join(content, renames.get(page.file) ?? page.file), writePage(page));
	}
	const isSetting = site.kind === "blog" ? /(^|\/)(authors\.(ya?ml|json)|tags\.yml|\.[^/]+)$/ : /(^|\/)(_category_\.(json|ya?ml)|\.[^/]+)$/;
	for (const file of others.filter((file) => !isSetting.test(file))) {
		copy(join(site.pages, file), join(content, renames.get(file) ?? file));
	}
}

function readFiles(site: OldSite): { pages: Page[]; others: string[] } {
	const files = walk(site.pages, site.statics);
	const isPart = (file: string) => site.dialect === "docusaurus" && /(^|\/)_[^/]*/.test(file) && !/_category_\.\w+$/.test(file);
	const pages = files.filter((file) => PAGE.test(file) && !isPart(file));
	return {
		pages: pages.map((file) => readPage(file, readFileSync(join(site.pages, file), "utf8"))),
		others: files.filter((file) => !PAGE.test(file) && !isPart(file) && !/\.(vue|[cm]?[jt]sx?|astro|css)$/.test(file)),
	};
}

function walk(root: string, skip: string[], folder = ""): string[] {
	return readdirSync(join(root, folder), { withFileTypes: true }).flatMap((entry) => {
		const file = posix.join(folder, entry.name);
		if (!entry.isDirectory()) {
			return entry.isFile() ? [file] : [];
		}
		const isOther = entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist" || skip.includes(join(root, file));
		return isOther ? [] : walk(root, skip, file);
	});
}

/** Pages that were the front page of their folder under another name. */
function moveIndexes(pages: Page[], renames: Map<string, string>): void {
	const files = new Set(pages.map(({ file }) => file));
	for (const { file, fields } of pages) {
		const folder = folderOf(file);
		const hasIndex = pages.some((other) => folderOf(other.file) === folder && isIndex(other.file));
		const isFront = text(fields.slug) === "/" && folder === "";
		const isNamesake = folder !== "" && basename(file, extname(file)).toLowerCase() === posix.basename(folder).toLowerCase();
		const target = posix.join(folder, `index${extname(file)}`);
		if ((isFront || isNamesake) && !hasIndex && !files.has(target) && ![...renames.values()].includes(target)) {
			renames.set(file, target);
		}
	}
}

/** PancakeMD leaves the number of `01-intro.md` out of the address, as Docusaurus does. The other tools had it in there. */
function keepAddresses(pages: Page[], { place, dialect }: OldSite, renames: Map<string, string>, move: Move): void {
	for (const page of pages) {
		const { file, fields } = page;
		const id = dialect === "docusaurus" ? text(fields.id) : undefined;
		const slug = text(fields.slug) ?? (id && id !== basename(file, extname(file)) && !renames.has(file) ? id : undefined);
		if (slug !== undefined && !(slug === "/" && renames.has(file))) {
			move(page, `/${posix.join(place, slug.startsWith("/") ? "" : folderOf(file), slug)}`.replace(/\/*$/, "/"));
		} else if (dialect !== "docusaurus") {
			move(page, addressOf(posix.join(place, renames.get(file) ?? file), (name) => name));
		}
	}
}

function addressOf(file: string, part = withoutNumber): string {
	const path = file.replace(/\.mdx?$/, "").replace(/(^|\/)(index|readme)$/i, "$1");
	return `/${path.split("/").map(part).join("/")}/`.replace(/\/{2,}/g, "/");
}

/** Folder settings from `_category_.json`. */
function readFolders(site: OldSite, others: string[]): Map<string, Folder> {
	const folders = new Map<string, Folder>();
	for (const file of others.filter((name) => /(^|\/)_category_\.(json|ya?ml)$/.test(name))) {
		const given = record(Bun.YAML.parse(readFileSync(join(site.pages, file), "utf8")));
		folders.set(folderOf(file), {
			title: text(given.label),
			description: text(record(given.link).description),
			order: typeof given.position === "number" ? given.position : undefined,
			collapsed: given.collapsed === true ? true : undefined,
		});
	}
	return folders;
}

function changeFields(page: Page, { dialect }: OldSite, notes: Notes): void {
	const { fields, changes } = page;
	if (dialect === "docusaurus") {
		move(page, "sidebar_label", "sidebarLabel");
		move(page, "sidebar_position", "order");
		for (const name of ["id", "slug", "hide_title", "hide_table_of_contents", "pagination_label", "sidebar_class_name"]) {
			drop(page, name);
		}
		if (fields.unlisted === true) {
			drop(page, "unlisted");
			Object.assign(changes, { sidebar: false, search: false, sitemap: false });
		}
	}
	if (dialect === "starlight") {
		const sidebar = record(fields.sidebar);
		if (fields.sidebar !== undefined) {
			drop(page, "sidebar");
			const badge = text(sidebar.badge) ?? text(record(sidebar.badge).text);
			const given = { sidebarLabel: text(sidebar.label), order: sidebar.order, badge, sidebar: sidebar.hidden === true ? false : undefined };
			Object.assign(changes, given);
		}
		for (const name of ["tableOfContents", "template", "editUrl", "lastUpdated", "slug"]) {
			drop(page, name);
		}
	}
	if (dialect === "vitepress") {
		for (const name of ["outline", "aside", "editLink", "lastUpdated"]) {
			drop(page, name);
		}
		if (fields.sidebar === false) {
			drop(page, "sidebar");
		}
		if (fields.layout !== undefined && fields.layout !== "home") {
			drop(page, "layout");
		}
	}
	if (dialect === "mkdocs") {
		const status = text(fields.status);
		if (status) {
			drop(page, "status");
			changes.badge = status;
		}
		for (const name of ["hide", "icon", "template"]) {
			drop(page, name);
		}
		if (typeof fields.search === "object") {
			const { exclude, boost } = record(fields.search);
			Object.assign(changes, { search: exclude === true ? false : undefined }, typeof boost === "number" ? { boost } : {});
		}
	}
	if (dialect === "other") {
		otherFields(page);
	}
	if (fields.head !== undefined) {
		const tags = headTags(fields.head);
		changes.head = tags.length > 0 ? tags : undefined;
		if (tags.length < list(fields.head).length) {
			notes.add("Tags with text in them, such as inline scripts, were left out of the head of the page", page.file);
		}
	}
}

/** Fields of Mintlify, GitBook, Hugo and the others, which mean the same under another name. */
function otherFields(page: Page): void {
	const { fields, changes } = page;
	for (const name of ["sidebarTitle", "linkTitle", "nav_title"]) {
		move(page, name, "sidebarLabel");
	}
	for (const name of ["weight", "nav_order"]) {
		move(page, name, "order");
	}
	move(page, "tag", "badge");
	if (fields.description === undefined) {
		move(page, "subtitle", "description");
	}
	const old = [fields.redirect_from, fields.aliases].flat().filter((path): path is string => typeof path === "string" && path !== "").map((path) => (path.startsWith("/") ? path : posix.join("/", folderOf(page.file), path)));
	if (old.length > 0) {
		const all = [...new Set([changes.redirectFrom, ...old].flat().filter(Boolean))];
		Object.assign(changes, { redirect_from: undefined, aliases: undefined, redirectFrom: all.length === 1 ? all[0] : all });
	}
	const address = text(fields.url);
	if (address && /^https?:/.test(address)) {
		drop(page, "url");
		changes.link = address;
	}
	if (fields.icon !== undefined) {
		changes.icon = newIcon(String(fields.icon).toLowerCase());
	}
	if (fields.nav_exclude === true || fields.hidden === true) {
		changes.sidebar = false;
	}
	for (const name of ["layout", "mode", "parent", "grand_parent", "has_children", "has_toc", "nav_exclude", "hidden", "permalink", "slug", "full", "cover", "coverY", "coverLight", "theme", "bookCollapseSection", "bookFlatSection", "bookToc"]) {
		drop(page, name);
	}
}

function move({ fields, changes }: Page, from: string, to: string): void {
	if (fields[from] !== undefined) {
		changes[from] = undefined;
		changes[to] = fields[from];
	}
}

function drop({ fields, changes }: Page, name: string): void {
	if (fields[name] !== undefined) {
		changes[name] = undefined;
	}
}

/** The opening of a VitePress or Starlight front page, as a PancakeMD landing page. */
function home(page: Page): string {
	const { fields, changes } = page;
	const hero = record(fields.hero);
	if (fields.hero === undefined && fields.layout !== "home") {
		return "";
	}
	const image = typeof hero.image === "string" ? hero.image : (text(record(hero.image).src) ?? text(record(hero.image).file) ?? text(record(hero.image).light));
	const actions = list(hero.actions).map(record).map((action) => `[${text(action.text) ?? "More"}](${text(action.link) ?? "/"})`);
	const features = list(fields.features).map(record).map((feature) => {
		const link = text(feature.link);
		const title = text(feature.title) ?? "";
		return `- ${link ? `[${title}](${link})` : `**${title}**`} — ${text(feature.details) ?? ""}`;
	});
	Object.assign(changes, { hero: undefined, features: undefined, layout: "home" });
	changes.title = text(hero.text) ?? text(hero.title) ?? text(hero.name) ?? titleOf(page);
	changes.description = text(hero.tagline) ?? fields.description;
	const alt = text(record(record(hero).image).alt) ?? "";
	const parts = [actions.join(" "), image && `![${alt}](${image})`, features.length > 0 && `:::cards\n${features.join("\n")}\n:::`];
	const opening = parts.filter(Boolean).join("\n\n");
	page.body = `${opening}\n\n${page.body}`;
	return "";
}

/** Gives folders their name and place, with a page for a folder that has none. */
function nameFolders(folders: Map<string, Folder>, pages: Page[], renames: Map<string, string>): Page[] {
	return [...folders].flatMap(([folder, { title, description, order, collapsed }]): Page[] => {
		const own = pages.find(({ file }) => folderOf(file) === folder && isIndex(renames.get(file) ?? file));
		if (own) {
			const label = title && title !== titleOf(own) ? { sidebarLabel: title } : {};
			Object.assign(own.changes, { sidebar_position: undefined }, order === undefined ? {} : { order }, collapsed ? { collapsed } : {}, label);
			return [];
		}
		const inside = pages.filter(({ file, changes }) => file.startsWith(`${folder}/`) && changes.sidebar !== false);
		const name = title ?? words(posix.basename(folder));
		if (inside.length === 0 || (order === undefined && name === words(posix.basename(folder)))) {
			return [];
		}
		const links = inside
			.sort((a, b) => Number(a.changes.order ?? 0) - Number(b.changes.order ?? 0) || a.file.localeCompare(b.file, "en", { numeric: true }))
			.map((page) => `- [${titleOf(page) ?? words(basename(page.file, extname(page.file)))}](./${posix.relative(folder, renames.get(page.file) ?? page.file)})`);
		const changes = { title: name, description, order, collapsed };
		return [{ file: `${folder}/index.md`, head: "", fields: {}, changes, body: links.join("\n") }];
	});
}

function words(name: string): string {
	const plain = name.replace(/^\d+[-_. ]+/, "").replace(/[-_]+/g, " ");
	return plain.charAt(0).toUpperCase() + plain.slice(1);
}

function newConfig(site: OldSite, context: Pick<Context, "notes" | "extra">, nav: OldNav): Record<string, unknown> {
	const { logo, base, links, redirects, head, ...rest } = site.config;
	const file = (value: unknown) => {
		const path = String(value).replace(/^\//, "");
		const places = [...site.statics.map((dir) => [dir, ""] as const), [site.pages, site.place] as const, [site.root, undefined] as const];
		const found = places.find(([dir]) => existsSync(join(dir, path)));
		if (!found) {
			return undefined;
		}
		if (found[1] !== undefined) {
			return posix.join(found[1], path);
		}
		const place = `assets/${basename(path)}`;
		context.extra.set(join(site.root, path), `content/${place}`);
		return place;
	};
	const tags = headTags(head);
	if (tags.length < list(head).length) {
		context.notes.add("Tags with text in them, such as inline scripts, were left out of the head of the site");
	}
	const { light, dark, replacesTitle } = record(logo);
	const shown = light ? { light: file(light), dark: file(dark), ...(replacesTitle ? { replacesTitle } : {}) } : logo ? file(logo) : undefined;
	const isFound = typeof shown === "string" || (shown?.light && shown.dark);
	const config = {
		...rest,
		base: base && base !== "/" ? base : undefined,
		logo: isFound ? shown : undefined,
		links: list(links).length > 0 ? links : undefined,
		nav: Object.keys(nav).length > 0 ? nav : undefined,
		head: tags.length > 0 ? tags : undefined,
		redirects: Object.keys(record(redirects)).length > 0 ? redirects : undefined,
	};
	return Object.fromEntries(Object.entries(config).filter(([, value]) => value !== undefined));
}

function write(file: string, body: string): void {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, body);
}

function copy(from: string, to: string): void {
	mkdirSync(dirname(to), { recursive: true });
	cpSync(from, to);
}

/** `written` tells where a page of the old site is now. */
function report({ out, pages, notes, problems }: Migration, site: OldSite, written: (file: string) => string): void {
	banner("migrate");
	success(`Copied ${plural(pages, "page")} from ${site.name} to ${linkedFolder(out)}. The old folder is unchanged.\n`);
	if (notes.all.size > 0) {
		heading("Look at these yourself");
		for (const [note, files] of notes.all) {
			info(wrap(note, 4));
			const [first, second, third, ...more] = files;
			for (const file of [first, second, third].filter((name) => name !== undefined)) {
				console.log(`    ${color.dim("│")} ${fileLink(pathText(file), written(file))}`);
			}
			if (more.length > 0) {
				console.log(`    ${color.dim(`│ and ${more.length} more`)}`);
			}
			console.log("");
		}
	}
	if (problems.length > 0) {
		const codes = [...Map.groupBy(problems, ({ code }) => code)].sort((a, b) => b[1].length - a[1].length);
		heading(`pancakemd check finds ${plural(problems.length, "problem")} in the new site`);
		for (const [code, found] of codes) {
			console.log(`    ${color.yellow(String(found.length).padStart(4))}  ${code}  ${color.dim(`${found[0]?.message ?? ""}`)}`);
		}
		console.log("");
	}
	const place = relative(process.cwd(), out).split(sep).join("/");
	const next = [place && `cd ${place}`, "npm install", problems.length > 0 && "npx pancakemd check", "npm run dev", text(site.config.site) && `npx pancakemd check --old-site ${site.config.site}${text(site.config.base) ?? ""}`];
	nextSteps(next.filter((step): step is string => Boolean(step)));
}
