import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join, posix } from "node:path";
import { type ResolvedConfig, loadConfig } from "../../config";
import { NoContentError, PAGE, isSiteFile } from "../../content";
import { openEngine } from "../../engine";
import type { NativeEngine } from "../../native";
import { siteNavigation } from "../../nav-config";
import { displayPath } from "../../paths";
import { pageRoute } from "../../routes";
import type { NavItem as SiteItem, Page as SitePage } from "../../types";
import { readPage, titleOf } from "./frontmatter";
import { menuNav, readMenus } from "./menus";
import { type NavItem, type Notes, type OldSite, type Page, link, list, record, text } from "./types";

interface Tool {
	name: string;
	/** The settings that show that a folder is of this tool. */
	files: string[];
	/** What has to be in that file, when others use the same name. */
	holds?: RegExp;
	/** Places of the pages, when PancakeMD would look somewhere else. */
	pages?: string[];
	statics?: string[];
	/** Whether addresses ended in `.html`. */
	hasHtml?: boolean;
	/** Where the pages were on the site. */
	place?: (root: string) => string;
	config?: (root: string, notes: Notes) => Record<string, unknown>;
}

const LANGUAGE_FILES = ["toml", "yaml", "yml", "json"];
const SPHINX = ["conf.py", "docs/conf.py", "docs/source/conf.py", "doc/conf.py", "source/conf.py"];

const HUGO = [...LANGUAGE_FILES.map((end) => `hugo.${end}`), "config.toml", "config/_default/hugo.toml", "config/_default/hugo.yaml", "config/_default/config.toml"];

/** In the order in which they are tried. */
const TOOLS: Tool[] = [
	{ name: "Mintlify", files: ["docs.json", "mint.json"], holds: /"navigation"\s*:/, config: mintlify },
	{ name: "Fumadocs", files: ["source.config.ts", "source.config.js", "source.config.mjs"], pages: ["content/docs", "src/content/docs", "content"], statics: ["public"], place: fumadocsPlace },
	{ name: "Nextra", files: ["package.json"], holds: /"nextra"\s*:/, pages: ["content", "src/content", "pages", "src/pages"], statics: ["public"], config: nextra },
	{ name: "mdBook", files: ["book.toml"], hasHtml: true, config: mdbook },
	{ name: "GitBook", files: [".gitbook.yaml", "SUMMARY.md"], config: gitbook },
	{ name: "Quarto", files: ["_quarto.yml", "_quarto.yaml"], hasHtml: true, config: quarto },
	{ name: "DocFX", files: ["docfx.json"], hasHtml: true, config: docfx },
	{ name: "MyST", files: ["myst.yml"] },
	{ name: "Jupyter Book", files: ["_toc.yml"], hasHtml: true },
	{ name: "Sphinx", files: SPHINX, hasHtml: true },
	{ name: "Hugo", files: HUGO, statics: ["static"], config: hugo },
	{ name: "Jekyll", files: ["_config.yml"], hasHtml: true, config: jekyll },
	{ name: "docsify", files: ["index.html", "docs/index.html"], holds: /\$docsify|docsify(?:@|\.min|\/)/, config: docsify },
];
export const OTHER_TOOLS = TOOLS.map(({ name }) => name);

/** Files that only mean something to the old tool. */
const SETTING = /(^|\/)(_meta(\.global)?\.\w+|meta(\.[\w-]+)?\.json|SUMMARY\.md|_(sidebar|navbar|coverpage|Sidebar)\.md|_toc\.ya?ml|toc\.ya?ml|conf\.py|_quarto\.ya?ml|docfx\.json|(docs|mint|package|package-lock)\.json|book\.toml|myst\.ya?ml|_config\.yml|Gemfile(\.lock)?|Makefile|make\.bat)$|\.(html?|rst|txt|vue|astro|css|scss|[cm]?[jt]sx?|py|ipynb)$/;

/** A site of one of the tools whose pages PancakeMD can show as they are. Its own reader does most of the work. */
export async function readOther(root: string, notes: Notes): Promise<OldSite | undefined> {
	const tool = TOOLS.find(({ files, holds }) => {
		const file = files.map((name) => join(root, name)).find((path) => existsSync(path));
		return file && (!holds || holds.test(readFileSync(file, "utf8")));
	});
	if (!tool) {
		return undefined;
	}
	const config = await open(root, tool);
	const engine = openEngine(config, { images: false, drafts: true });
	engine.load();
	const found = pagesOf(engine, config, tool);
	fill(found.pages, tool, root, notes);
	const menus = await readMenus(config.content, notes);
	const place = tool.place?.(root) ?? "";
	const old = { title: config.title, description: config.description, ...tool.config?.(root, notes) };
	const { files, ...settings } = old as typeof old & { files?: Map<string, string>; languages?: string[] };
	const others = filesOf(config, root, tool);
	for (const file of others.filter((name) => name.startsWith(".gitbook/"))) {
		found.renames.set(file, file.slice(".gitbook/".length));
	}
	if (readdirSync(config.content, { recursive: true, encoding: "utf8" }).some((file) => file.endsWith(".rst") && !file.includes("node_modules"))) {
		notes.add("Pages in reStructuredText were left out. Turn them into Markdown first, for example with rst-to-myst");
	}
	if (others.length > 0 && readdirSync(config.content, { recursive: true, encoding: "utf8" }).some((file) => file.endsWith(".ipynb") && !file.includes("node_modules"))) {
		notes.add("Notebooks were left out. PancakeMD shows them as they are: copy them to content/ yourself");
	}
	return {
		dialect: "other",
		name: tool.name,
		root,
		pages: config.content,
		place,
		statics: (tool.statics ?? []).map((folder) => join(root, folder)),
		snippets: [],
		config: { ...settings, redirectHtml: tool.hasHtml && !isPretty(root) ? true : undefined },
		files,
		hasOwnSlugs: true,
		translations: (list(settings.languages) as string[]).slice(1),
		given: { ...found, others },
		nav: (pages) => (menus.size > 0 ? menuNav(menus, pages, tool.name === "Fumadocs") : (parentNav(pages) ?? outlineNav(engine, config, pages))),
	};
}

/** The settings with which PancakeMD would show this folder. Nothing is written in it. */
async function open(root: string, tool: Tool): Promise<ResolvedConfig> {
	const config = await loadConfig(root).catch((error) => {
		throw error instanceof NoContentError ? new Error(`This ${tool.name} site has no Markdown in ${displayPath(error.dir)}`) : error;
	});
	const quiet = { ...config, lastUpdated: false, contributors: false };
	const own = tool.pages?.map((folder) => join(root, folder)).find((folder) => existsSync(folder));
	if (own && own !== config.content) {
		return { ...quiet, content: own, contentIsProject: false, contentIgnore: [], outline: undefined };
	}
	const isPart = tool.name === "Jekyll" && dirname(config.content) === root && ["index.md", "index.markdown"].some((name) => existsSync(join(root, name)));
	return isPart ? { ...quiet, content: root, contentIsProject: true, contentIgnore: ["_site", "vendor", "node_modules", "README.md", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "CHANGELOG.md", "LICENSE.md"], outline: undefined } : quiet;
}

/** Puts the values of the settings where a page asks for them. */
function fill(pages: Page[], { name }: Tool, root: string, notes: Notes): void {
	if (name === "Hugo") {
		const site = record(first(root, HUGO).params);
		for (const page of pages) {
			const own = { ...site, ...page.fields, ...record(page.fields.params) };
			page.body = page.body.replace(/\{\{([<%])\s*param\s+"?([\w.-]+)"?\s*[%>]\}\}/g, (all, _mark, path: string) => {
				const value = path.split(".").reduce<unknown>((part, key) => record(part)[key], own);
				return typeof value === "string" || typeof value === "number" ? String(value) : all;
			});
			// Hugo takes attributes from the line below. Only the width of a picture means something here.
			page.body = page.body.split(CODE).map((part, i) => (i % 2 === 1 ? part : part.replace(/^(!\[.*\)|[^\n]+)\n\{((?:\s*(?:[.#][\w-]+|[\w-]+=(?:"[^"\n]*"|[^\s"}]+)))+)\s*\}[ \t]*$/gm, (_, line: string, given: string) => {
				const width = line.startsWith("![") ? /\bwidth="?(\d+)/.exec(given)?.[1] : undefined;
				return width ? `${line}{width=${width}}` : line;
			}))).join("");
		}
	}
	if (name === "Mintlify") {
		const values = record(first(root, ["docs.json"]).variables);
		for (const page of pages) {
			// A value in the text stays one, and code gets what it is now.
			page.body = page.body.split(CODE).map((part, i) => part?.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, key: string) => (!(key in values) ? all : i % 2 === 1 ? String(values[key]) : `:var[${key}]`)) ?? "").join("");
			const [, prop] = /^_|\/_|^snippets\//.test(page.file) ? (/\{(\w+)\}/.exec(page.body.split(CODE).filter((_, i) => i % 2 === 0).join("")) ?? []) : [];
			if (prop) {
				notes.add(`This text got {${prop}} from each page that shows it, which PancakeMD cannot do. Write the word itself, or make a component`, page.file);
			}
		}
	}
}

/** Code in a page, as a whole match between the other parts. */
const CODE = /(^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$|`[^`\n]+`)/m;

interface Found {
	pages: Page[];
	/** New paths of pages and files that need another one. */
	renames: Map<string, string>;
	/** Where pages were on the old site. */
	addresses: Map<string, string>;
	/** Texts that other pages take in, which are no pages themselves. */
	parts: Set<string>;
}

function pagesOf(engine: NativeEngine, config: ResolvedConfig, { name }: Tool): Found {
	const found: Found = { pages: [], renames: new Map(), addresses: new Map(), parts: new Set() };
	const taken = new Set<string>();
	const wanted: string[] = [];
	const add = (file: string, route?: string): void => {
		const source = engine.pageText(file);
		if (source === null) {
			return;
		}
		const page = readPage(file, yamlHead(source));
		if (route && page.fields.openapi && page.body.trim() === "") {
			return;
		}
		found.pages.push(page);
		const next = route ? nameFor(file, route) : file.replace(/^\.gitbook\//, "").replace(/^(?!_)/, "_").replace(/\.(?!mdx?$)\w+$/, ".md");
		const free = taken.has(next) ? file : next;
		taken.add(free);
		if (free !== file) {
			found.renames.set(file, free);
		}
		if (route) {
			found.addresses.set(file, oldAddress(page, name));
		} else {
			found.parts.add(file);
			page.changes.title = undefined;
		}
		for (const [, path = ""] of page.body.matchAll(/^[ \t]*:{2,3}include\{file="([^"#]+)/gm)) {
			wanted.push(path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(file), path));
		}
	};
	for (const route of engine.routes()) {
		const { source } = JSON.parse(engine.page(route) ?? "{}") as Partial<SitePage>;
		if (source && PAGE.test(source) && !/\.(ipynb|csv)$/.test(source) && existsSync(join(config.content, source))) {
			add(source, route);
		}
	}
	for (let file = wanted.shift(); file !== undefined; file = wanted.shift()) {
		if (!found.pages.some((page) => page.file === file)) {
			add(file);
		}
	}
	return found;
}

/** The path that gives a page this address in PancakeMD. */
function nameFor(file: string, route: string): string {
	const plain = file
		.replace(/\.(?!mdx?$)\w+$/, ".md")
		.replace(/(^|\/)_index\.mdx?$/, "$1index.md")
		.split("/")
		.filter((part, i, parts) => i === parts.length - 1 || !/^\([^)]*\)$/.test(part))
		.join("/");
	const isSame = pageRoute(`/${plain}`) === route || /\([^)]*\)\//.test(file);
	return isSame ? plain : `${route.slice(1, -1) || "index"}${extname(plain)}`;
}

/** Hugo also takes TOML between lines of `+++`. */
function yamlHead(source: string): string {
	const [whole = "", head = ""] = /^\+\+\+[ \t]*\r?\n([\s\S]*?)\r?\n\+\+\+[ \t]*(?:\r?\n|$)/.exec(source) ?? [];
	if (!whole) {
		return source;
	}
	try {
		return `---\n${Bun.YAML.stringify(plainDates(Bun.TOML.parse(head)), null, 2).trimEnd()}\n---\n${source.slice(whole.length)}`;
	} catch {
		return source;
	}
}

/** Dates of TOML are objects, which YAML cannot write. */
function plainDates(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value));
}

function oldAddress({ file, fields }: Page, tool: string): string {
	const own = text(fields.permalink) ?? (tool === "Hugo" ? text(fields.url) : undefined);
	if (own && !/[:{]/.test(own)) {
		return `/${own.replace(/^\/+|\/+$|\.html$/g, "")}/`.replace("//", "/");
	}
	const parts = file.replace(/\.\w+$/, "").split("/").filter((part) => !/^\([^)]*\)$/.test(part));
	if (/^_?(index|readme)$/i.test(parts.at(-1) ?? "")) {
		parts.pop();
	}
	const slug = tool === "Hugo" ? text(fields.slug) : undefined;
	const address = [...(slug ? parts.slice(0, -1) : parts), ...(slug ? [slug] : [])].join("/");
	return `/${tool === "Hugo" ? address.toLowerCase().replace(/ /g, "-") : address}/`.replace("//", "/");
}

/** Pictures, downloads and descriptions of an API beside the pages. */
function filesOf({ content, contentIsProject, contentIgnore }: ResolvedConfig, root: string, { name }: Tool): string[] {
	const all = new Bun.Glob("**/*").scanSync({ cwd: content, dot: true, onlyFiles: true });
	const apis = name === "Mintlify" ? apiFiles(root) : new Set<string>();
	return [...all].map((file) => file.replaceAll("\\", "/")).filter((file) => {
		if (apis.has(file) || (file.startsWith(".gitbook/assets/") && name === "GitBook")) {
			return true;
		}
		return !PAGE.test(file) && !SETTING.test(file) && isSiteFile(file, { isProject: contentIsProject, ignore: contentIgnore }) && !/^(dist|_book|_site)\//.test(file);
	});
}

function outlineNav(engine: NativeEngine, config: ResolvedConfig, pages: Page[]): NavItem[] {
	if (!config.outline) {
		return [];
	}
	const byFile = new Map(pages.map((page) => [page.file, page]));
	const read = (items: SiteItem[]): NavItem[] =>
		items.flatMap((item): NavItem[] => {
			const inside = item.type === "group" ? read(item.items) : undefined;
			const title = item.type === "group" ? item.label : item.title;
			if (item.type === "link" && item.elsewhere) {
				return [{ label: title, href: item.href }];
			}
			const { source } = JSON.parse((item.href && engine.page(`/${item.href.slice(config.base.length)}`)) || "{}") as Partial<SitePage>;
			const page = source === undefined ? undefined : byFile.get(source);
			const label = inside || (page && title !== titleOf(page)) ? title : undefined;
			return page || (inside && inside.length > 0) ? [{ label, file: page?.file, items: inside }] : [];
		});
	const items = Object.values(siteNavigation(engine, config).sidebars).flatMap(read);
	const [only] = items;
	// A site with one tab has everything in a group with the name of that tab.
	return items.length === 1 && only?.items?.some(({ items: inside }) => inside) && !only.file ? only.items : items;
}

/** Just the Docs: a page names the title of the page above it. */
function parentNav(pages: Page[]): NavItem[] | undefined {
	if (!pages.some(({ fields }) => text(fields.parent))) {
		return undefined;
	}
	const place = ({ fields }: Page) => (typeof fields.nav_order === "number" ? fields.nav_order : Number.POSITIVE_INFINITY);
	const below = (parent: string | undefined, above: string | undefined): NavItem[] =>
		pages
			.filter((page) => text(page.fields.parent) === parent && (!text(page.fields.grand_parent) || page.fields.grand_parent === above) && page.fields.nav_exclude !== true)
			.sort((a, b) => place(a) - place(b) || String(titleOf(a)).localeCompare(String(titleOf(b))))
			.map((page) => {
				const title = titleOf(page);
				const items = title && title !== parent ? below(title, parent) : [];
				return items.length > 0 ? { label: title, file: page.file, items } : { file: page.file };
			});
	return below(undefined, undefined);
}

function read(file: string): unknown {
	if (!existsSync(file) || !statSync(file).isFile()) {
		return undefined;
	}
	try {
		const content = readFileSync(file, "utf8");
		return file.endsWith(".toml") ? Bun.TOML.parse(content) : file.endsWith(".json") ? JSON.parse(content) : Bun.YAML.parse(content);
	} catch {
		return undefined;
	}
}

const first = (root: string, files: string[]) => record(files.map((file) => read(join(root, file))).find((found) => found !== undefined));

/** Redirects as the config has them. Patterns stay behind, with a note. */
function redirects(pairs: [unknown, unknown][], notes: Notes): Record<string, string> {
	const plain = pairs.filter((pair): pair is [string, string] => Boolean(text(pair[0]) && text(pair[1])));
	const isPattern = ([from, to]: [string, string]) => /[:*(]/.test(from) || /[*(]|\/:/.test(to);
	if (plain.some(isPattern)) {
		notes.add(`Redirects with a pattern were left out: ${plain.filter(isPattern).map(([from]) => from).join(", ")}. Put them in content/public/_redirects, in the form that your host knows`);
	}
	const address = (path: string) => (/^https?:/.test(path) ? path : `/${path.replace(/^\/+/g, "")}`);
	const page = (path: string) => address(path).replace(/\.(?:mdx?|html)$/, "");
	return Object.fromEntries(plain.filter((pair) => !isPattern(pair)).map(([from, to]) => [address(from), page(to)]));
}

function mintlify(root: string, notes: Notes): Record<string, unknown> {
	const docs = first(root, ["docs.json", "mint.json"]);
	const { navbar, footer, footerSocials, colors, logo, topbarLinks, topbarCtaButton, favicon } = docs;
	const primary = record(record(navbar).primary ?? topbarCtaButton);
	const links = [...list(record(navbar).links ?? topbarLinks), primary].map(record);
	const socials = Object.entries(record(record(footer).socials ?? footerSocials));
	const { primary: accent, light } = record(colors);
	const icon = text(favicon) ?? text(record(favicon).light);
	const languages = list(record(docs.navigation).languages).map(record).toSorted((a, b) => Number(b.default === true) - Number(a.default === true));
	const codes = languages.map(({ language }) => text(language)).filter((code) => code !== undefined);
	const isDrawn = icon && /\.(svg|png)$/.test(icon) && existsSync(join(root, icon));
	return {
		title: text(docs.name),
		description: text(docs.description),
		languages: codes.length > 1 && codes.slice(1).every((code) => existsSync(join(root, code))) ? codes : undefined,
		// The logo is all that Mintlify shows, so it has the name in it.
		logo: (text(logo) ?? text(record(logo).light)) && { light: text(logo) ?? record(logo).light, dark: text(logo) ?? record(logo).dark ?? record(logo).light, replacesTitle: true },
		links: [...links.flatMap(({ label, name, type, href, url }) => link(label ?? name ?? type, href ?? url)), ...socials.flatMap(([name, href]) => link(name, href))],
		redirects: redirects(list(docs.redirects).map(record).map(({ source, destination }) => [source, destination]), notes),
		files: new Map([
			...(Object.keys(record(docs.variables)).length > 0 ? [["variables.yml", `${Bun.YAML.stringify(docs.variables, null, 2).trimEnd()}\n`] as [string, string]] : []),
			...(text(accent) ? [["components/brand.css", `:root {\n\t--pc-accent: ${text(light) ? `light-dark(${accent}, ${light})` : accent};\n}\n`] as [string, string]] : []),
			...(isDrawn ? [[`content/icon${extname(icon)}`, readFileSync(join(root, icon), "utf8")] as [string, string]] : []),
		]),
	};
}

/** Files with an API that the settings of Mintlify name. */
function apiFiles(root: string): Set<string> {
	const found = new Set<string>();
	const visit = (value: unknown): void => {
		if (typeof value === "string" && /\.(json|ya?ml)$/.test(value) && !/^https?:/.test(value)) {
			found.add(value.replace(/^\/|^\.\//, ""));
		} else if (typeof value === "object" && value !== null) {
			Object.values(value).forEach(visit);
		}
	};
	visit(first(root, ["docs.json", "mint.json"]));
	return new Set([...found].filter((file) => /["']?(openapi|swagger)["']?\s*:/.test(existsSync(join(root, file)) ? readFileSync(join(root, file), "utf8") : "")));
}

function fumadocsPlace(root: string): string {
	const file = ["lib/source.ts", "src/lib/source.ts", "app/source.ts", "lib/source.tsx"].map((name) => join(root, name)).find((path) => existsSync(path));
	const base = file && /\bbaseUrl:\s*["'`]([^"'`]*)["'`]/.exec(readFileSync(file, "utf8"))?.[1];
	return (base ?? "/docs").replace(/^\/+|\/+$/g, "");
}

function nextra(root: string, notes: Notes): Record<string, unknown> {
	const file = ["js", "mjs", "ts", "cjs"].map((end) => join(root, `next.config.${end}`)).find((path) => existsSync(path));
	const source = file ? readFileSync(file, "utf8") : "";
	const pairs = [...source.matchAll(/\bsource:\s*["'`]([^"'`]+)["'`]\s*,\s*destination:\s*["'`]([^"'`]+)["'`]/g)].map(([, from, to]): [string?, string?] => [from, to]);
	return { redirects: redirects(pairs as [unknown, unknown][], notes), base: /\bbasePath:\s*["'`]([^"'`]+)["'`]/.exec(source)?.[1] };
}

function mdbook(root: string, notes: Notes): Record<string, unknown> {
	const html = record(record(first(root, ["book.toml"]).output).html);
	const pairs = Object.entries(record(html.redirect)).map(([from, to]): [string, string] => [from, String(to)]);
	return { base: text(html["site-url"]), links: link("GitHub", html["git-repository-url"]), redirects: redirects(pairs, notes) };
}

function gitbook(root: string, notes: Notes): Record<string, unknown> {
	const { root: folder, redirects: old } = first(root, [".gitbook.yaml"]);
	return { title: titleOfReadme(join(root, text(folder) ?? "")), redirects: redirects(Object.entries(record(old)), notes) };
}

function titleOfReadme(root: string): string | undefined {
	const file = join(root, "README.md");
	return existsSync(file) ? /^#\s+(.+?)\s*$/m.exec(readFileSync(file, "utf8"))?.[1]?.replace(/[*_`]/g, "") : undefined;
}

function quarto(root: string): Record<string, unknown> {
	const { website, book } = first(root, ["_quarto.yml", "_quarto.yaml"]);
	const site = { ...record(website), ...record(book) };
	return { ...address(site["site-url"]), links: link("GitHub", site["repo-url"]) };
}

function docfx(root: string): Record<string, unknown> {
	const { _appTitle, _appName } = record(record(first(root, ["docfx.json"]).build).globalMetadata);
	return { title: text(_appName) ?? text(_appTitle) };
}

function hugo(root: string): Record<string, unknown> {
	const settings = first(root, HUGO);
	const params = record(settings.params);
	return { ...address(settings.baseURL ?? settings.baseurl), title: text(settings.title), description: text(params.description), links: link("GitHub", params.github_repo ?? params.githubRepo) };
}

function jekyll(root: string): Record<string, unknown> {
	const { url, baseurl, aux_links: others } = first(root, ["_config.yml"]);
	return { ...address(url), base: text(baseurl), links: Object.entries(record(others)).flatMap(([name, href]) => link(name, [href].flat()[0])) };
}

function docsify(root: string): Record<string, unknown> {
	const page = ["index.html", "docs/index.html"].map((name) => join(root, name)).find((file) => existsSync(file));
	const source = page ? readFileSync(page, "utf8") : "";
	const option = (name: string) => new RegExp(`\\b${name}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`).exec(source)?.[1];
	const repo = option("repo");
	return { title: option("name")?.replace(/<[^>]*>/g, "").trim(), links: link("GitHub", repo && !/^https?:/.test(repo) ? `https://github.com/${repo}` : repo) };
}

/** Jekyll and Sphinx can leave `.html` out of addresses. */
function isPretty(root: string): boolean {
	return /^permalink:\s*["']?(pretty|\/.*\/)["']?\s*$/m.test(existsSync(join(root, "_config.yml")) ? readFileSync(join(root, "_config.yml"), "utf8") : "");
}

function address(url: unknown): { site?: string; base?: string } {
	const parsed = text(url) ? URL.parse(String(url)) : null;
	return parsed && !/example\.(com|org)$/.test(parsed.hostname) ? { site: parsed.origin, base: parsed.pathname } : {};
}
