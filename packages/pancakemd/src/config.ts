import { existsSync, statSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { cacheFolder } from "./cache-folder";
import { type ResolvedLanguage, resolveLanguages } from "./i18n/languages";
import { checkConfig } from "./config-options";
import { readBook } from "./books";
import { CONFIG_FILES, type ContentFolder, type Project, findContent, holdsPages, hasOtherComponents } from "./content";
import { type Diagnostic, ProblemError, errorDiagnostic } from "./diagnostics";
import { type CloudflareSetup, cloudflareSetup } from "./publish/cloudflare-setup";
import { type CrawlerRules, crawlerRules } from "./publish/robots";
import { hostedAddress } from "./publish/hosted";
import { type ResolvedVersion, resolveVersions } from "./versions/resolve";
import { findOutline } from "./outline";
import { PACKAGE_CONFIG, packageOptions } from "./package-config";
import { PACKAGE } from "./package-dir";
import { type ExtendedPackage, findPackages } from "./packages";
import { type Repository, editPattern, repositoryAround } from "./repository";
import type { AnalyticsConfig, Announcement, ApiConfig, Assistant, BrowserAiConfig, CodeConfig, CommentsConfig, CoverageSource, HeaderLink, HeadTag, Logo, Look, NavEntry, SearchOptions, SiteFooter, UserConfig, WritingOptions } from "./types";

export interface ResolvedConfig {
	root: string;
	title: string;
	description?: string;
	site?: string;
	base: string;
	socialImages: boolean | "site";
	assistants: Assistant[];
	feedback?: string;
	analytics?: AnalyticsConfig;
	comments?: CommentsConfig;
	printPage: boolean;
	offline: boolean;
	/** Undefined until the build knows how many pages there are. */
	inlineStyles?: boolean;
	head: HeadTag[];
	redirects: Record<string, string>;
	redirectHtml: boolean;
	searchEngines: boolean;
	aiCrawlers: CrawlerRules;
	webmcp: boolean;
	originTrials: string[];
	browserAi: Required<BrowserAiConfig>;
	agentCatalog: boolean;
	indexNow: boolean;
	/** Undefined for a site that is somewhere else. */
	cloudflare?: CloudflareSetup;
	/** The base of the whole site, also in a language or version, which has a longer `base`. */
	siteBase: string;
	logo?: Logo;
	look?: Look;
	links: HeaderLink[];
	footer?: SiteFooter;
	announcement?: Announcement;
	editLink?: string;
	/** The config file, when there is one. */
	file?: string;
	content: string;
	/** Whether the content folder is the project itself, so files other than pages and media are left out. */
	contentIsProject: boolean;
	/** The repository around the content folder. Without git it is the site itself. */
	project: Project;
	/** Paths in the content folder that are not part of the site. */
	contentIgnore: string[];
	/** File in the content folder with the order of the pages, as another tool wrote it. */
	outline?: string;
	out: string;
	components: string;
	/** What the site builds on, later ones win. */
	packages: ExtendedPackage[];
	/** Files that the options of packages name, such as a logo, by path in the published site. */
	packageFiles: Map<string, string>;
	variables: string;
	writing: WritingOptions;
	covers: (string | CoverageSource)[];
	styles: string[];
	directives: Record<string, string>;
	fields?: string[];
	port: number;
	code: CodeConfig;
	api: ApiConfig;
	theme: string;
	/** Undefined when search is off. */
	search?: SearchOptions;
	llms: boolean;
	images: boolean;
	lastUpdated: boolean;
	typography: boolean;
	autoTerms: boolean;
	math: NonNullable<UserConfig["math"]>;
	contributors: boolean;
	/** Changes to the sidebar of a section, by the name of its folder. */
	nav?: NavEntry[] | Record<string, NavEntry[]>;
	/** The main language comes first. */
	languages: ResolvedLanguage[];
	/** Folders in the content folder that hold a translation. */
	translations: string[];
	/** From new to old; empty on a site without versions. */
	versions: ResolvedVersion[];
	/** Leaves the content of other versions in the cache, for the build that follows. */
	keepsCheckouts?: boolean;
	/** Mistakes in the config that do not stop the build. */
	problems: Diagnostic[];
}

/** The part of the config that the render workers use. The rest reaches them with the site. */
export type WorkerConfig = Pick<ResolvedConfig, "root" | "content" | "out" | "base" | "theme" | "components" | "packages" | "look" | "styles" | "directives"> & {
	/** The pages were not written for PancakeMD. */
	isLoose: boolean;
};

export function workerConfig({ root, content, out, base, theme, components, packages, look, styles, directives, project }: ResolvedConfig): WorkerConfig {
	return { root, content, out, base, theme, components, packages, look, styles, directives, isLoose: project?.loose === true };
}

/** `overrides` come from the command line. */
export async function loadConfig(root: string, overrides: Pick<UserConfig, "site" | "base"> = {}): Promise<ResolvedConfig> {
	const file = configFile(root);
	const own = file ? await importConfig(file) : {};
	const problems = file ? checkConfig(own, file) : [];
	if (file) {
		problems.push(...checkValues(root, own, file, problems));
	}
	stopOnErrors(problems);
	const packages = findPackages(root, own.extends);
	const shared = await Promise.all(packages.filter(hasOptions).map(async (item) => packageOptions(item, await importConfig(join(item.folder, PACKAGE_CONFIG)))));
	problems.push(...shared.flatMap((found) => found.problems));
	stopOnErrors(problems);
	const user = withShared(own, shared.map(({ options }) => options));
	const manifest = await readManifest(root);
	const out = resolve(root, user.out ?? "dist");
	const components = resolve(root, user.components ?? "components");
	// The components of a React project are not for here.
	const isOwn = user.components !== undefined || !hasOtherComponents(root);
	const content = findContent(root, user.content, [out, ...(user.components || !holdsPages(components) ? [components] : []), ...packages.map((item) => item.folder)]);
	const repository = repositoryAround(content.dir);
	const book = readBook(root);
	const title = user.title ?? book?.title ?? humanize(manifest.name ?? siteName(root, repository));
	const base = normalizeBase(overrides.base ?? user.base ?? "/");
	const languages = resolveLanguages(user);
	const translations = languages.filter(({ main }) => !main).map(({ code }) => code);
	const versions = resolveVersions(user.versions);
	if (file) {
		problems.push(...checkFolders(content.dir, translations, versions, file));
	}
	const resolved: ResolvedConfig = {
		root,
		file,
		title,
		description: user.description ?? book?.description ?? manifest.description,
		site: origin(overrides.site ?? user.site ?? hostedAddress(process.env)),
		base,
		head: user.head ?? [],
		socialImages: user.socialImages ?? "site",
		assistants: user.assistants ?? ["chatgpt", "claude", "perplexity"],
		feedback: user.feedback,
		analytics: user.analytics,
		comments: user.comments,
		printPage: user.printPage ?? false,
		offline: user.offline ?? false,
		inlineStyles: user.inlineStyles,
		redirects: user.redirects ?? {},
		redirectHtml: user.redirectHtml ?? false,
		searchEngines: user.searchEngines ?? true,
		aiCrawlers: crawlerRules(user.aiCrawlers),
		webmcp: user.webmcp !== false,
		originTrials: typeof user.webmcp === "object" ? [user.webmcp.originTrial].flat() : [],
		browserAi: browserAi(user.browserAi),
		agentCatalog: user.agentCatalog ?? crawlerRules(user.aiCrawlers).assistants,
		indexNow: user.indexNow ?? false,
		siteBase: base,
		logo: logo(user.logo, base),
		look: user.look,
		links: user.links ?? [],
		footer: user.footer,
		announcement: typeof user.announcement === "string" ? announcement(user.announcement) : user.announcement,
		editLink: editLink(user.editLink ?? true, content.dir),
		content: content.dir,
		contentIsProject: content.isProject,
		contentIgnore: content.ignore,
		outline: findOutline(content.dir, root),
		project: projectAround(root, content, repository, title),
		out,
		components: isOwn ? components : join(cacheFolder(root), "no-components"),
		packages,
		packageFiles: new Map(shared.flatMap(({ files }) => files)),
		variables: resolve(root, user.variables ?? "variables.yml"),
		writing: user.writing ?? {},
		covers: [user.covers ?? []].flat(),
		styles: (user.styles ?? []).map((style) => resolve(root, style)),
		directives: user.directives ?? {},
		fields: user.fields,
		code: user.code ?? {},
		api: user.api ?? {},
		port: user.port ?? 4321,
		theme: join(PACKAGE, "theme"),
		search: searchOptions(user.search ?? true),
		llms: user.llms ?? true,
		images: user.images ?? true,
		lastUpdated: user.lastUpdated ?? true,
		math: user.math ?? content.isFound,
		typography: user.typography ?? true,
		autoTerms: user.autoTerms ?? true,
		contributors: user.contributors ?? false,
		nav: user.nav,
		languages,
		translations,
		versions,
		problems,
	};
	if (typeof user.cloudflare === "object" && user.cloudflare.domain && !resolved.site) {
		problems.push({ level: "warning", code: "config/cloudflare-domain", message: "cloudflare.domain needs the address of the site", file, near: "cloudflare", hint: 'Add site: "https://docs.example.com"' });
	}
	return { ...resolved, cloudflare: cloudflareSetup(user.cloudflare, resolved) };
}

function stopOnErrors(problems: Diagnostic[]): void {
	if (problems.some((problem) => problem.level === "error")) {
		throw new ProblemError(problems);
	}
}

function hasOptions({ folder }: ExtendedPackage): boolean {
	return existsSync(join(folder, PACKAGE_CONFIG));
}

/** Later packages win over earlier ones, and the site over all of them. An option counts as a whole. */
function withShared(own: UserConfig, shared: UserConfig[]): UserConfig {
	const set = Object.entries(own).filter(([, value]) => value !== undefined);
	return Object.assign({}, ...shared, Object.fromEntries(set));
}

/** Mistakes that only show when a value is used. All are found in one run. */
function checkValues(root: string, user: UserConfig, file: string, found: Diagnostic[]): Diagnostic[] {
	const isUsable = (option: keyof UserConfig) => user[option] !== undefined && !found.some(({ level, near }) => level === "error" && near === option);
	const attempt = (option: keyof UserConfig, use: () => unknown): Diagnostic[] => {
		try {
			use();
			return [];
		} catch (error) {
			return [{ level: "error", code: "config/wrong-value", message: (error as Error).message, file, near: option }];
		}
	};
	const missing = (near: string, message: string): Diagnostic => ({ level: "error", code: "config/missing-path", message, file, near });
	return [
		...(isUsable("content") && !isFolder(resolve(root, String(user.content))) ? [missing("content", `the content folder ${user.content} does not exist`)] : []),
		...(isUsable("styles") ? (user.styles ?? []) : []).filter((style) => !existsSync(resolve(root, style))).map((style) => missing(style, `the style ${style} does not exist`)),
		...(isUsable("extends") ? attempt("extends", () => findPackages(root, user.extends)) : []),
		...(isUsable("site") ? attempt("site", () => origin(user.site)) : []),
		...((isUsable("languages") || isUsable("text")) && !found.some(({ level, near }) => level === "error" && (near === "languages" || near === "text")) ? attempt(user.languages ? "languages" : "text", () => resolveLanguages(user)) : []),
		...(isUsable("versions") ? attempt("versions", () => resolveVersions(user.versions)) : []),
	];
}

function origin(site: string | undefined): string | undefined {
	if (!site) {
		return undefined;
	}
	if (!URL.canParse(site) || !/^https?:/.test(site)) {
		throw new Error(`"site" needs a full address such as "https://docs.example.com", got "${site}".`);
	}
	const { origin, pathname } = new URL(site);
	if (pathname !== "/") {
		throw new Error(`"site" is the address without a folder. Use site: "${origin}" and base: "${pathname}".`);
	}
	return origin;
}

function checkFolders(content: string, translations: string[], versions: ResolvedVersion[], file: string): Diagnostic[] {
	const taken = versions.find(({ path }) => path && (translations.includes(path) || existsSync(join(content, path))));
	if (taken) {
		const message = `the version ${taken.label} would be published at /${taken.path}/, where your content already has a folder`;
		throw new ProblemError([{ level: "error", code: "config/version-path", message, file, near: "versions", hint: 'Add another "path" to this version' }]);
	}
	return translations
		.filter((code) => !isFolder(join(content, code)))
		.map((code): Diagnostic => {
			const message = `there is no translation in ${code} yet, so every page shows the original text`;
			const hint = `Put translated pages in the folder ${code} of your content, with the same file names`;
			return { level: "warning", code: "config/no-translation", message, file, near: "languages", hint };
		});
}

function editLink(value: boolean | string, content: string): string | undefined {
	if (typeof value !== "string") {
		return value ? editPattern(content) : undefined;
	}
	return value;
}

/** An empty text switches off the one from a package. */
function announcement(text: string): Announcement | undefined {
	return text ? { text } : undefined;
}

function logo(value: UserConfig["logo"], base: string): Logo | undefined {
	if (!value) {
		return undefined;
	}
	const files = typeof value === "string" ? { light: value, dark: value } : value;
	const url = (file: string) => (/^(?:https?:)?\/\//.test(file) ? file : `${base}${file.replace(/^\.?\//, "")}`);
	return { light: url(files.light), dark: url(files.dark), replacesTitle: files.replacesTitle ?? false };
}

export function configFile(root: string): string | undefined {
	return CONFIG_FILES.map((name) => join(root, name)).find(existsSync);
}

async function importConfig(file: string): Promise<UserConfig> {
	const config = await readConfig(file).catch((error) => {
		const problem = errorDiagnostic(error, "config/broken", "the config could not be read: ");
		const hint = problem.message.includes("Cannot find package") ? "Install the dependencies first, for example with npm install" : undefined;
		throw new ProblemError([{ ...problem, hint, file: problem.file ?? file }]);
	});
	if (typeof config === "object" && config !== null && !Array.isArray(config)) {
		return config;
	}
	const message = file.endsWith(".json") ? "the config needs to be an object" : "the config has no default export";
	const hint = file.endsWith(".json") ? '{ "title": "My docs" }' : 'export default defineConfig({ title: "My docs" })';
	throw new ProblemError([{ level: "error", code: "config/broken", message, file, hint: `Write ${hint}` }]);
}

let loads = 0;

/** The number in the address makes a changed config load again in a running dev server. */
async function readConfig(file: string): Promise<unknown> {
	return file.endsWith(".json") ? Bun.file(file).json() : (await import(`${file}?load=${loads++}`)).default;
}

function isFolder(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

/** Names of a package that is never published, which say nothing about the project. */
const ONLY_PLACE = /^(?:monorepo|root|dev-root|workspace|repo|docs?|website|site|documentation)$/i;

async function readManifest(root: string): Promise<{ name?: string; description?: string }> {
	const file = Bun.file(join(root, "package.json"));
	const manifest = (await file.exists()) ? await file.json().catch(() => ({})) : {};
	const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
	const name = text(manifest?.name)?.replace(/^@([^/]+)\/(?:monorepo|root|workspace|repo|docs?|website|site)$/i, "$1").replace(/-(?:monorepo|root|workspace|project)$/i, "");
	return { name: name && ONLY_PLACE.test(name) ? undefined : name, description: text(manifest?.description) };
}

/** A folder such as `docs` says nothing about what is documented. */
const PLAIN_NAME = /^(?:docs?|documentation|content|src|source|site|website|web|book|guide|pages|wiki|main|[a-z]{2}(?:-[a-z]{2,4})?)$/i;

function siteName(root: string, repository: Repository | undefined): string {
	const name = basename(root);
	return repository?.name && (repository.root === root || PLAIN_NAME.test(name)) ? repository.name : name;
}

function projectAround(root: string, { dir, readme, isFound }: ContentFolder, repository: Repository | undefined, name: string): Project {
	const top = repository?.root ?? root;
	const inside = (path: string) => relative(top, path).replaceAll("\\", "/");
	return { root: top, name, cache: join(cacheFolder(root), "notebooks"), loose: isFound, place: inside(dir), web: repository?.web, front: readme && inside(join(root, readme)) };
}

function humanize(name: string): string {
	const words = name.replace(/^@[^/]+\//, "").replace(/[-_.]+/g, " ").trim();
	return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Docs";
}

function searchOptions(search: boolean | SearchOptions): SearchOptions | undefined {
	return search === true ? {} : search || undefined;
}

function browserAi(value: boolean | BrowserAiConfig = false): Required<BrowserAiConfig> {
	const { summary = false, ask = false } = typeof value === "object" ? value : { summary: value, ask: value };
	return { summary, ask };
}

function normalizeBase(base: string): string {
	const trimmed = base.replace(/^\/+|\/+$/g, "");
	return trimmed ? `/${trimmed}/` : "/";
}
