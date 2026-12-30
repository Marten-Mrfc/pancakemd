import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, posix, resolve } from "node:path";
import { runConfig } from "./config-file";
import { type NavItem, type Notes, type OldSite, type Page, list, record, text } from "./types";

const SCRIPTS = ["ts", "js", "mjs", "mts", "cjs", "cts"];

/** Finds out which tool a folder uses and where its pages, files and sidebar are. */
export async function readOldSite(folder: string, notes: Notes): Promise<OldSite> {
	const root = resolve(folder);
	if (!existsSync(root) || !statSync(root).isDirectory()) {
		throw new Error(`There is no folder ${folder}`);
	}
	const mkdocs = first(root, ["mkdocs.yml", "mkdocs.yaml"]);
	if (mkdocs) {
		return readMkdocs(mkdocs);
	}
	const docusaurus = first(root, SCRIPTS.map((end) => `docusaurus.config.${end}`));
	if (docusaurus) {
		return readDocusaurus(root, docusaurus, notes);
	}
	const astro = first(root, SCRIPTS.map((end) => `astro.config.${end}`));
	if (astro && existsSync(join(root, "src/content/docs"))) {
		return readStarlight(root, astro, notes);
	}
	for (const place of ["", "docs", "doc", "website"]) {
		if (existsSync(join(root, place, ".vitepress"))) {
			return readVitepress(join(root, place), notes);
		}
	}
	const inside = ["website", "docs", "documentation", "site"].find((name) => {
		const files = ["mkdocs.yml", ...SCRIPTS.flatMap((end) => [`docusaurus.config.${end}`, `astro.config.${end}`])];
		return files.some((file) => existsSync(join(root, name, file)));
	});
	const hint = inside ? ` Did you mean ${posix.join(folder, inside)}?` : "";
	throw new Error(`${folder} is not a site of Docusaurus, VitePress, Starlight or MkDocs.${hint} Plain Markdown needs no conversion: run pancakemd dev there.`);
}

function first(root: string, files: string[]): string | undefined {
	return files.map((file) => join(root, file)).find((file) => existsSync(file));
}

async function options(file: string | undefined, notes: Notes): Promise<Record<string, unknown>> {
	if (!file) {
		return {};
	}
	try {
		return record(await runConfig(file));
	} catch (error) {
		const reason = error instanceof AggregateError ? String(error.errors[0]) : (error as Error).message;
		notes.add(`${basename(file)} could not be read, so title, links and order are missing (${reason.split("\n")[0]})`);
		return {};
	}
}

async function readDocusaurus(root: string, file: string, notes: Notes): Promise<OldSite> {
	const config = await options(file, notes);
	const preset = record(list(config.presets).flatMap((entry) => (Array.isArray(entry) ? [record(entry[1])] : []))[0]);
	const docs = record(preset.docs);
	const theme = record(config.themeConfig);
	const navbar = record(theme.navbar);
	const place = plainPlace(text(docs.routeBasePath) ?? "docs");
	const sidebarFile = text(docs.sidebarPath) ?? SCRIPTS.map((end) => `sidebars.${end}`).find((name) => existsSync(join(root, name)));
	if (existsSync(join(root, "versioned_docs"))) {
		notes.add("Only the newest docs were taken along, not the ones in versioned_docs");
	}
	if (existsSync(join(root, "src/pages"))) {
		notes.add("Pages in src/pages are React and were not taken along. Write a content/index.md with layout: home for the front page");
	}
	const site: OldSite = {
		dialect: "docusaurus",
		name: "Docusaurus",
		root,
		pages: join(root, text(docs.path) ?? "docs"),
		place,
		statics: (list(config.staticDirectories).length > 0 ? list(config.staticDirectories) : ["static"]).map((dir) => join(root, String(dir))),
		snippets: [],
		config: {
			title: text(config.title),
			description: text(config.tagline),
			site: text(config.url),
			base: text(config.baseUrl),
			logo: logoOf(record(navbar.logo).src, record(navbar.logo).srcDark),
			head: config.headTags,
			redirects: Object.fromEntries(plugins(config, "client-redirects").flatMap(({ redirects }) => list(redirects).map(record).flatMap(({ from, to }) => pairs([from].flat(), to)))),
			links: list(navbar.items).map(record).flatMap((item) => link(item.label, item.href)),
		},
		nav: await docusaurusNav(root, sidebarFile, notes),
	};
	site.more = [...(await moreDocs(site, config, notes)), ...blogOf(site, preset.blog)];
	const translations = translationsOf(site, list(record(config.i18n).locales).map(String));
	site.more.push(...translations.parts);
	site.config.languages = languageList(text(record(config.i18n).defaultLocale), translations.codes);
	return site;
}

async function docusaurusNav(root: string, file: string | undefined, notes: Notes): Promise<OldSite["nav"]> {
	const path = file && resolve(root, file);
	const sidebars = path && existsSync(path) ? await options(path, notes) : {};
	return (pages) => Object.values(sidebars).flatMap((sidebar) => docusaurusItems(sidebar, docusaurusIds(pages)));
}

/** Other folders with docs, each from a plugin of its own. */
async function moreDocs(site: OldSite, config: Record<string, unknown>, notes: Notes): Promise<OldSite[]> {
	const folders = plugins(config, "content-docs").filter(({ path }) => text(path) && existsSync(join(site.root, String(path))));
	return Promise.all(
		folders.map(async ({ path, routeBasePath, sidebarPath }) => ({
			...site,
			pages: join(site.root, String(path)),
			place: plainPlace(text(routeBasePath) ?? "docs"),
			nav: await docusaurusNav(site.root, text(sidebarPath), notes),
		})),
	);
}

function blogOf(site: OldSite, given: unknown): OldSite[] {
	const { path, routeBasePath, authorsMapPath } = record(given);
	const pages = join(site.root, text(path) ?? "blog");
	const place = plainPlace(text(routeBasePath) ?? "blog");
	if (given === false || place === "" || !existsSync(pages)) {
		return [];
	}
	return [{ ...site, kind: "blog", pages, place, nav: () => [], authors: join(pages, text(authorsMapPath) ?? "authors.yml") }];
}

/** Translated docs and posts, which Docusaurus keeps in `i18n/<language>/`. */
function translationsOf(site: OldSite, locales: string[]): { parts: OldSite[]; codes: string[] } {
	const folder = join(site.root, "i18n");
	const codes = existsSync(folder) ? readdirSync(folder).filter((code) => locales.includes(code)).sort((a, b) => locales.indexOf(a) - locales.indexOf(b)) : [];
	const parts = codes.flatMap((code) => {
		const docs: OldSite = { ...site, kind: "translation", pages: join(folder, code, "docusaurus-plugin-content-docs/current"), place: posix.join(code, site.place), nav: () => [] };
		const blog = (site.more ?? []).filter(({ kind }) => kind === "blog").map((part) => ({ ...part, pages: join(folder, code, "docusaurus-plugin-content-blog"), place: posix.join(code, part.place) }));
		return [docs, ...blog].filter(({ pages }) => existsSync(pages));
	});
	return { parts, codes: codes.filter((code) => parts.some(({ place }) => `${place}/`.startsWith(`${code}/`))) };
}

function plainPlace(path: string): string {
	return path.replace(/^\/+|\/+$/g, "");
}

/** The `languages` option. A site in English only needs none. */
function languageList(main: string | undefined, others: string[]): string[] | undefined {
	const first = main ?? "en";
	return others.length === 0 && /^en\b/i.test(first) ? undefined : [first, ...others];
}

/** Languages with a folder of their own next to the pages of the main language. */
function translationFolders(locales: unknown, pages: string, notes: Notes): string[] {
	const names = Object.entries(record(locales)).filter(([name, value]) => name !== "root" && !/^https?:/.test(String(record(value).link)));
	const folders = names.map(([name]) => name).filter((name) => existsSync(join(pages, name)));
	if (folders.length > 0 && !("root" in record(locales))) {
		notes.add("Every language has a folder of its own. PancakeMD wants the main one in content/ itself, and the others listed in languages");
		return [];
	}
	return folders;
}

/** Pages by the name that sidebars.js uses: the path without numbers, with the id from the frontmatter. */
function docusaurusIds(pages: Page[]): Map<string, string> {
	return new Map(
		pages.flatMap(({ file, fields }) => {
			const plain = file.replace(/\.mdx?$/, "");
			const folder = posix.dirname(plain) === "." ? "" : `${posix.dirname(plain)}/`;
			const names = [plain, `${folder}${text(fields.id) ?? posix.basename(plain)}`];
			return names.flatMap((name) => [name, withoutNumbers(name)]).map((name): [string, string] => [name, file]);
		}),
	);
}

function withoutNumbers(path: string): string {
	return path.replace(/(^|\/)\d+\s*[-_.]+\s*(?=[^\d\s/])/g, "$1");
}

function docusaurusItems(value: unknown, ids: Map<string, string>): NavItem[] {
	if (!Array.isArray(value)) {
		return Object.entries(record(value)).map(([label, items]) => ({ label, items: docusaurusItems(items, ids) }));
	}
	return value.flatMap((entry): NavItem[] => {
		if (typeof entry === "string") {
			return page(ids.get(entry));
		}
		const item = record(entry);
		const label = text(item.label);
		if (item.type === undefined) {
			return docusaurusItems(item, ids);
		}
		if (item.type === "doc" || item.type === "ref") {
			return page(ids.get(String(item.id)), label);
		}
		if (item.type === "autogenerated") {
			return [{ auto: String(item.dirName).replace(/^\.$/, "") }];
		}
		if (item.type === "category") {
			const own = ids.get(String(record(item.link).id));
			return [{ label, file: own, items: docusaurusItems(list(item.items), ids) }];
		}
		return [];
	});
}

async function readVitepress(root: string, notes: Notes): Promise<OldSite> {
	const names = SCRIPTS.flatMap((end) => [`.vitepress/config.${end}`, `.vitepress/config/index.${end}`]);
	const config = await options(first(root, names), notes);
	const theme = record(config.themeConfig);
	const pages = join(root, text(config.srcDir) ?? ".");
	const translations = translationFolders(config.locales, pages, notes);
	if (Object.keys(record(config.rewrites)).length > 0) {
		notes.add("The old config has rewrites, so some pages have another address now");
	}
	if (existsSync(join(root, ".vitepress/theme"))) {
		notes.add("Vue components and styles in .vitepress/theme were not taken along");
	}
	const logo = theme.logo;
	return {
		dialect: "vitepress",
		translations,
		name: "VitePress",
		root,
		pages,
		place: "",
		statics: [join(pages, "public")],
		snippets: [],
		config: {
			title: text(config.title),
			description: text(config.description),
			languages: languageList(text(record(record(config.locales).root).lang) ?? text(config.lang), translations),
			site: text(record(config.sitemap).hostname),
			head: config.head,
			base: text(config.base),
			logo: logoOf(typeof logo === "string" ? logo : (record(logo).light ?? record(logo).src), record(logo).dark),
			links: list(theme.socialLinks).map(record).flatMap((item) => link(item.icon, item.link)),
		},
		nav: (all) => {
			const files = new Set(all.map(({ file }) => file));
			const sidebar = theme.sidebar;
			if (Array.isArray(sidebar)) {
				return vitepressItems(sidebar, "", files);
			}
			return Object.entries(record(sidebar))
				.filter(([path]) => path.startsWith("/"))
				.flatMap(([, value]) => vitepressItems(value, "", files));
		},
	};
}

function vitepressItems(value: unknown, base: string, files: Set<string>): NavItem[] {
	if (!Array.isArray(value)) {
		const { items, base: own } = record(value);
		return Array.isArray(items) ? vitepressItems(items, text(own) ?? base, files) : [];
	}
	return value.map(record).flatMap((item): NavItem[] => {
		const within = text(item.base) ?? base;
		const label = text(item.text)?.replace(/<[^>]+>/g, "").trim();
		const file = text(item.link) && byAddress(within + String(item.link), files);
		const items = item.items ?? item.children;
		return items || file ? [{ label, file: file || undefined, items: items ? vitepressItems(items, within, files) : undefined }] : [];
	});
}

async function readStarlight(root: string, file: string, notes: Notes): Promise<OldSite> {
	const config = await options(file, notes);
	const starlight = list(config.integrations).flat().map(record).find((entry) => entry.title !== undefined || entry.sidebar !== undefined) ?? {};
	const logo = record(starlight.logo);
	const title = starlight.title;
	const pages = join(root, "src/content/docs");
	const translations = translationFolders(starlight.locales, pages, notes);
	if (Object.keys(record(starlight.components)).length > 0) {
		notes.add("Replaced Starlight components were not taken along. pancakemd eject lists the parts you can change");
	}
	if (list(starlight.customCss).length > 0) {
		notes.add("Styles from customCss were not taken along. Start with --pc-accent in components/brand.css");
	}
	const social = starlight.social;
	const links = Array.isArray(social)
		? social.map(record).flatMap((item) => link(item.label, item.href))
		: Object.entries(record(social)).flatMap(([name, href]) => link(name, href));
	return {
		dialect: "starlight",
		translations,
		name: "Starlight",
		root,
		pages,
		place: "",
		statics: [join(root, "public")],
		snippets: [],
		config: {
			title: text(title) ?? text(Object.values(record(title))[0]),
			description: text(starlight.description),
			languages: languageList(text(record(record(starlight.locales).root).lang), translations),
			head: starlight.head,
			site: text(config.site),
			base: text(config.base),
			redirects: Object.fromEntries(Object.entries(record(config.redirects)).flatMap(([from, to]) => pairs([from], record(to).destination ?? to))),
			logo: logoOf(logo.src ?? logo.light, logo.dark, logo.replacesTitle === true),
			links,
		},
		nav: (pages) => starlightItems(list(starlight.sidebar), new Set(pages.map((entry) => entry.file))),
	};
}

function starlightItems(items: unknown[], files: Set<string>): NavItem[] {
	return items.flatMap((entry): NavItem[] => {
		if (typeof entry === "string") {
			return page(byAddress(entry, files));
		}
		const item = record(entry);
		const label = text(item.label);
		const auto = record(item.autogenerate).directory;
		if (auto !== undefined) {
			return [{ label, auto: String(auto).replace(/^\/|\/$/g, "") }];
		}
		if (item.items) {
			return [{ label, items: starlightItems(list(item.items), files) }];
		}
		const address = text(item.slug) ?? text(item.link);
		return address === undefined && item.slug !== "" ? [] : page(byAddress(address ?? "", files), label);
	});
}

function readMkdocs(file: string): OldSite {
	const root = dirname(file);
	const source = readFileSync(file, "utf8").replaceAll(/!!python\/\S+|!ENV\b|!relative\b/g, "");
	const config = record(Bun.YAML.parse(source));
	const theme = record(config.theme);
	const extensions = list(config.markdown_extensions).map(record);
	const snippets = record(extensions.find((entry) => entry["pymdownx.snippets"])?.["pymdownx.snippets"]);
	const maps = record(record(list(config.plugins).map(record).find((entry) => entry.redirects)?.redirects).redirect_maps);
	const folders = [snippets.base_path ?? "."].flat().map((dir) => resolve(root, String(dir)));
	const pages = join(root, text(config.docs_dir) ?? "docs");
	const blog = mkdocsBlog(list(config.plugins));
	return {
		dialect: "mkdocs",
		blog,
		authors: blog && join(pages, blog.folder, ".authors.yml"),
		hasOwnSlugs: extensions.some((entry) => record(entry.toc).slugify !== undefined),
		name: "MkDocs",
		root,
		pages,
		place: "",
		statics: [],
		snippets: folders,
		config: {
			title: text(config.site_name),
			languages: languageList(text(theme.language), []),
			description: text(config.site_description),
			...address(text(config.site_url)),
			redirects: Object.fromEntries(Object.entries(maps).flatMap(([from, to]) => pairs([pageAddress(from)], pageAddress(String(to))))),
			logo: logoOf(theme.logo, undefined),
			links: link("GitHub", config.repo_url),
		},
		nav: () => mkdocsItems(list(config.nav)),
	};
}

function mkdocsBlog(plugins: unknown[]): OldSite["blog"] {
	const isBlog = (name: string) => name === "blog" || name === "material/blog";
	const found = plugins.find((entry) => (typeof entry === "string" ? isBlog(entry) : Object.keys(record(entry)).some(isBlog)));
	if (found === undefined) {
		return undefined;
	}
	const given = record(Object.values(record(found))[0]);
	const folder = text(given.blog_dir) ?? "blog";
	return { folder: folder === "." ? "" : folder, posts: (text(given.post_dir) ?? "posts").replace("{blog}/", ""), isDefaultAddress: !given.post_url_format && !given.post_url_date_format };
}

function pageAddress(file: string): string {
	return /^https?:/.test(file) ? file : `/${file.replace(/\.md(?=#|$)/, "/").replace(/(^|\/)(index|README)\/(?=#|$)/, "$1")}`;
}

/** Old and new addresses. Those with a pattern in them are left out. */
function pairs(from: unknown[], to: unknown): [string, string][] {
	const target = text(to);
	return from.flatMap((old): [string, string][] => (target && text(old) && !/[[*]/.test(String(old)) ? [[String(old), target]] : []));
}

/** Options of a Docusaurus plugin. */
function plugins(config: Record<string, unknown>, name: string): Record<string, unknown>[] {
	return list(config.plugins).flatMap((entry) => (Array.isArray(entry) && String(entry[0]).includes(name) ? [record(entry[1])] : []));
}

function mkdocsItems(items: unknown[], label?: string): NavItem[] {
	return items.flatMap((entry): NavItem[] => {
		if (typeof entry === "string") {
			return /\.md$/.test(entry) ? [{ label, file: posix.normalize(entry) }] : [];
		}
		return Object.entries(record(entry)).flatMap(([name, value]) =>
			Array.isArray(value) ? [{ label: name, items: mkdocsItems(value) }] : mkdocsItems([value], name),
		);
	});
}

function page(file: string | undefined, label?: string): NavItem[] {
	return file ? [{ label, file }] : [];
}

/** The page that was served at an address. */
export function byAddress(link: string, files: Set<string>): string | undefined {
	const plain = posix.normalize(link.replace(/[?#].*$/, "")).replace(/^[./]+/, "").replace(/\.(html|md|mdx)$/, "").replace(/\/$/, "");
	const names = plain === "" ? ["index", "README"] : [plain, `${plain}/index`, `${plain}/README`];
	return names.flatMap((name) => [`${name}.md`, `${name}.mdx`]).find((name) => files.has(name));
}

function address(url: string | undefined): { site?: string; base?: string } {
	const parsed = url ? URL.parse(url) : null;
	return parsed ? { site: parsed.origin, base: parsed.pathname } : {};
}

function logoOf(light: unknown, dark: unknown, replacesTitle = false): unknown {
	const main = text(light);
	if (main && replacesTitle) {
		return { light: main, dark: text(dark) ?? main, replacesTitle };
	}
	return main && text(dark) ? { light: main, dark: text(dark) } : main;
}

const ICONS = /^(github|gitlab|discord|slack|youtube|npm|mastodon|bluesky|linkedin|x|twitter)$/i;

function link(label: unknown, href: unknown): { label: string; href: string }[] {
	const url = text(href);
	if (!url || !/^https?:/.test(url)) {
		return [];
	}
	const name = text(label) ?? URL.parse(url)?.hostname ?? url;
	return [{ label: ICONS.test(name) ? (NAMES[name.toLowerCase()] ?? name.charAt(0).toUpperCase() + name.slice(1)) : name, href: url }];
}

const NAMES: Record<string, string> = { github: "GitHub", gitlab: "GitLab", youtube: "YouTube", npm: "npm", linkedin: "LinkedIn" };
