import type { TextKey, Texts, Translate } from "./i18n/text";
import type { Child, Html } from "./jsx-runtime";

export interface Fragment {
	html: string;
	slots?: Slot[];
}

export interface Slot {
	name: string;
	kind: "component" | "directive" | "code";
	props: Record<string, unknown>;
	/** Some attributes hold an element, such as `icon={<Lamp />}`. Components get those as HTML. */
	rich?: boolean;
	children?: Fragment;
	/** The formatted label, only when it differs from the plain text in `props.label`. */
	label?: Fragment;
	/** The text of a directive without content, as it is in the source file. */
	written?: string;
	/** Line in the source file. */
	line?: number;
	/** The included file this came from, when it is not the page itself. */
	file?: string;
}

export interface Diagnostic {
	level: "error" | "warning";
	/** Short and stable, such as "link/missing-page". */
	code: string;
	message: string;
	file?: string;
	line?: number;
	column?: number;
	hint?: string;
	/** Text to look for in the file when the line is not known. */
	near?: string;
	/** What `pancakemd check --fix` changes. Only there when one answer is clear. */
	fix?: Edit[];
	/** The version of PancakeMD that gave this its new name. */
	since?: string;
}

/** A text to replace in a source file. */
export interface Edit {
	/** Without this, the line of the problem. */
	line?: number;
	find: string;
	replace: string;
}

export interface PageReference {
	href: string;
	title: string;
	/** The description, or else the start of the first paragraph. */
	description?: string;
	icon?: string;
}

export interface GlossaryTerm extends Fragment {
	id: string;
	title: string;
	href: string;
	/** Where to read more, from the frontmatter of the term. */
	link?: string;
}

export interface GlossaryEntry extends GlossaryTerm {
	aliases: string[];
	usedBy: { title: string; href: string }[];
}

export interface Heading {
	depth: number;
	slug: string;
	text: string;
	/** The formatted heading without links, only when it differs from `text`. */
	label?: Fragment;
	/** The rendered label, filled in before the layout renders. */
	labelHtml?: Html;
}

export interface Page {
	source: string;
	/** The API description this page was made from. It then has no Markdown file. */
	origin?: string;
	route: string;
	category: string | null;
	title: string;
	titleSource: "frontmatter" | "heading" | "file";
	description: string | null;
	/** Start of the first paragraph as plain text. */
	excerpt: string | null;
	/** Address of the RSS feed with the news of this page or folder, without the base path. Published when the site has an address. */
	feed?: string;
	/** Path of the picture for shared links that was made for this page. */
	card?: string;
	draft: boolean;
	frontmatter: Record<string, unknown>;
	headings: Heading[];
	body: Fragment;
	lastUpdated: number | null;
	/** Names from the git history, the latest first. */
	contributors?: string[];
	/** When the original of this translation last changed. */
	originalUpdated?: number | null;
	/** There is no translation, so this is the original text. */
	fallback?: boolean;
	/** Language of a file such as `README.ja.md`, in a folder that was not made for PancakeMD. */
	language?: string;
	/** The text is mostly in a script that runs from right to left. */
	rtl?: boolean;
	/** Path from the content folder, which for a translation differs from `source`. Filled in before the layout renders. */
	file?: string;
	/** Address of the page that search engines should show instead of this one. */
	canonical?: string;
	reading: { words: number; minutes: number };
	/** The pages named by a `to` attribute, by address. Components get theirs as `props.target`. */
	references?: Record<string, PageReference>;
	/** The pages directly in a folder, by address of the folder, only on pages that use `<Pages />`. */
	lists?: Record<string, PageReference[]>;
	/** Glossary terms used on this page, each once. */
	terms?: GlossaryTerm[];
	/** The whole glossary, only on pages that use `<Glossary />`. */
	glossary?: GlossaryEntry[];
	/** Every page with a date, the newest first, only on pages that use `<Posts />`. */
	posts?: Post[];
	/** On a page with a date in a blog, the addresses of the pages about its tags and authors, by `tag:` or `author:` and the name. */
	postLinks?: Record<string, string>;
	/** The blog that this page about one tag or author was made for. It has no Markdown file. */
	blog?: { title: string; href: string };
	/** The blog that this page lists: its index page, and the pages without a file. */
	listing?: { title: string; href: string };
	/** The blog that this post is in. */
	post?: { title: string; href: string };
}

export interface Post {
	route: string;
	href: string;
	title: string;
	description?: string;
	/** Such as "2026-12-21". */
	date: string;
	tags?: string[];
	/** As written in the frontmatter. */
	authors?: unknown;
	image?: string;
	/** Smaller versions of the image, when it is a file of the site. */
	picture?: { srcset: string; width: number; height: number };
	draft?: boolean;
	/** Minutes it takes to read. */
	minutes: number;
	/** The addresses of the pages about its tags and authors, by `tag:` or `author:` and the name. */
	links?: Record<string, string>;
}

export type NavItem =
	| {
			type: "link";
			title: string;
			href: string;
			icon?: string;
			badge?: unknown;
			draft?: boolean;
			/** The link leaves this sidebar, to another section or website. */
			elsewhere?: boolean;
	  }
	| {
			type: "group";
			label: string;
			href?: string;
			icon?: string;
			badge?: unknown;
			collapsed?: boolean;
			/** The folder has posts, which "Next" on other pages skips. */
			blog?: boolean;
			items: NavItem[];
	  };

/** Sidebar items per category, in display order. */
export type Nav = Record<string, NavItem[]>;

export interface Navigation {
	/** Sidebar items per category. */
	sidebars: Nav;
	categories: Category[];
}

/** A top-level folder, in display order. */
export interface Category {
	id: string;
	title: string;
	href: string;
	icon?: string;
	badge?: unknown;
	/** The section has posts, which "Next" on other pages skips. */
	blog?: boolean;
}

export interface SiteLink {
	label: string;
	href: string;
	/** An icon name; the label then becomes its accessible name. */
	icon?: string;
}

/** A link in the header, or a button that opens a list of them. */
export type HeaderLink = SiteLink | (Pick<SiteLink, "label" | "icon"> & { items: SiteLink[] });

export interface SiteFooter {
	/** A line such as a licence or copyright notice. */
	text?: string;
	columns?: { title: string; links: SiteLink[] }[];
}

export interface Announcement {
	text: string;
	href?: string;
}

export interface Crumb {
	title: string;
	href?: string;
}

/** A page before or after this one. */
export interface Neighbour {
	title: string;
	href: string;
	/** The sidebar group it is in. */
	section?: string;
}

export interface Logo {
	light: string;
	dark: string;
	/** The logo already contains the site name, so do not print it again. */
	replacesTitle: boolean;
	/** Of files in the content folder. */
	sizes?: { light?: ImageSize; dark?: ImageSize };
}

export interface ImageSize {
	width: number;
	height: number;
}

export interface Language {
	/** Language code, such as "en" or "pt-BR". */
	code: string;
	/** Name of the language in that language. */
	label: string;
	dir: "ltr" | "rtl";
}

export interface LanguageConfig {
	code: string;
	/** Name in the language switcher. Default: the name of the language in that language. */
	label?: string;
	/** Writing direction. Default: known from the code. */
	dir?: "ltr" | "rtl";
	/** Site name in this language. */
	title?: string;
	description?: string;
}

interface NavMarks {
	/** A text, or one for each language: `{ en: "Help", nl: "Hulp" }`. */
	label: string | Record<string, string>;
	icon?: string;
	badge?: string;
}

/** The path of a page or folder, `"..."` for every page that is not named, a link with its own label, or a group. */
export type NavEntry =
	| string
	| (NavMarks & { href: string; items?: undefined })
	| (NavMarks & { href?: undefined; items: NavEntry[]; collapsed?: boolean });

export type VersionStatus = "current" | "old" | "next";

export interface VersionConfig {
	/** Name in the version switcher, such as "1.0". */
	label: string;
	/** Tag, branch or commit to take the content from. Leave it out for the current version, which is your content folder. */
	ref?: string;
	/** Folder of the version in the address. Default: made from the label. */
	path?: string;
	/** Content folder at that commit, when it was somewhere else then. */
	content?: string;
	/** Only a link to a version that is published somewhere else. */
	href?: string;
}

/** The page that is shown, in another version. */
export interface VersionLink {
	label: string;
	href: string;
	status: VersionStatus;
	/** This is the version the reader is in. */
	current: boolean;
	/** False when that version does not have this page; the link then goes to its home page. */
	exists: boolean;
	external?: boolean;
}

/** The page that is shown, in another language. */
export interface LanguageLink extends Language {
	href: string;
	current: boolean;
	exists: boolean;
	/** False when that language shows the original text. */
	translated: boolean;
}

export interface SiteIcon {
	rel: "icon" | "apple-touch-icon";
	href: string;
	type?: string;
}

/** One tag for the head, by name: { script: { src: "/stats.js", defer: true } }. */
export type HeadTag = Record<string, Record<string, string | number | boolean>>;

export interface SiteInfo {
	title: string;
	description?: string;
	/** Public address without a path, such as "https://docs.example.com". */
	origin?: string;
	/** Address of this language and version; `root` is the address of the whole site. */
	base: string;
	root: string;
	icons: SiteIcon[];
	assistants: Assistant[];
	/** There is a page with all pages, at `/print/`. */
	printPage: boolean;
	/** Readers keep a copy of the site, through the service worker at the root. */
	offline: boolean;
	/** Search engines may list the site. */
	searchEngines: boolean;
	/** AI companies may train models with the site. */
	training: boolean;
	/** What the WebMCP tools in the page can use: "search", "read" or both. Undefined without those tools. */
	webmcp?: string;
	/** Tokens of origin trials, for features that a browser only gives to sites that signed up. */
	originTrials: string[];
	/** What readers can do with the AI in their browser. */
	browserAi: Required<BrowserAiConfig>;
	/** Address of the list that tells AI agents what this site has for them. */
	catalog?: string;
	/** Address with `{query}` where AI agents can search the site, when it has one. */
	agentSearch?: string;
	/** Where answers to "Was this page helpful?" go. */
	feedback?: string;
	/** Where visits are counted. */
	analytics?: AnalyticsConfig;
	/** The discussions on GitHub that stand below pages. */
	comments?: CommentsConfig;
	/** Extra tags for the head of every page. */
	head: HeadTag[];
	/** Page background per theme, for the bars of a phone browser. */
	themeColor: { light: string; dark: string };
	/** Picture for links to pages without a picture of their own. */
	socialImage?: string;
	/** Colours for pictures that are made for shared links, when there are any: one for the site or one per page. */
	cards?: { each: boolean; accent: string };
	dev: boolean;
	search: boolean;
	markdown: boolean;
	lastUpdated: boolean;
	contributors: boolean;
	styles: string[];
	scripts: string[];
	logo?: Logo;
	links: HeaderLink[];
	footer?: SiteFooter;
	announcement?: Announcement;
	/** Address to edit a page, with {path} for its file. */
	editLink?: string;
	language: Language;
	/** Every interface text in this language; components read them with `context.t`. */
	text: Texts;
}

export interface RenderContext {
	site: SiteInfo;
	page: Page;
	slot?: Slot;
	/** The slot around this one, such as the Tabs a Tab sits in. */
	parent?: Slot;
	/** Interface text in the language of the page, such as `t("copy")`. */
	t: Translate;
	/** The files in `content/data`: `data.prices` is what `content/data/prices.yml` holds. */
	data: Record<string, unknown>;
	/** Reports a problem in the content; it is shown with the name of the page. */
	warn(message: string, hint?: string): void;
	/** Renders content the engine passed as data, such as the summary of a glossary term. */
	render(fragment: Fragment): Html;
}

export type ComponentProps = Record<string, unknown> & { children?: Html };
export type Component = (props: ComponentProps, context: RenderContext) => Child;

export interface LayoutProps {
	site: SiteInfo;
	page: Page;
	content: Html;
	sidebar: Html;
	/** Top-level folders in order, or none when the whole site is one section. The current one has the id of `page.category`. */
	categories: Category[];
	/** The category and groups this page is in, outermost first. */
	trail: Crumb[];
	/** This page in every version. Empty on a site without versions. */
	versions: VersionLink[];
	/** This page in every language. Empty on a site with one language. */
	languages: LanguageLink[];
	prev?: Neighbour;
	next?: Neighbour;
}

export interface LogoConfig {
	light: string;
	dark: string;
	/** The image already contains the name. */
	replacesTitle?: boolean;
}

/** How pages made from an OpenAPI file look. */
export interface ApiConfig {
	/**
	 * Adds a button to each endpoint, for a window where readers fill in and send the request. It goes from their browser
	 * straight to the API, which has to allow that (CORS).
	 * @default true
	 */
	console?: boolean;
	/**
	 * Languages of the request samples, in the order of the list. The first is shown until a reader chooses another.
	 * @default ["curl", "javascript", "python", "go", "php", "ruby", "java"]
	 */
	samples?: SampleLanguage[];
}

/** @internal */
export const SAMPLE_LANGUAGES = ["curl", "javascript", "python", "go", "php", "ruby", "java"] as const;
export type SampleLanguage = (typeof SAMPLE_LANGUAGES)[number];

export interface CodeConfig {
	/** Colours of code on light pages: the name of an editor theme such as "github-light", or the path of a VS Code theme. */
	light?: string;
	/** The same for dark pages. */
	dark?: string;
	/**
	 * Pages that explain a name. That name becomes a link in code blocks and in inline code:
	 * `{ createLamp: "reference/lamps.md#createlamp" }`, with paths from your content folder.
	 */
	links?: Record<string, string>;
	/**
	 * Commands for `pancakemd test`, for languages that it does not know or that you run in your own way:
	 * `{ rust: "rust-script {file}" }`. `{file}` becomes the file with the code.
	 */
	run?: Record<string, string>;
}

export interface WritingOptions {
	/**
	 * Words to avoid, with what to write instead: `{ utilize: "use", Github: "GitHub" }`. Small and capital letters count as the same.
	 * With an empty text there is nothing to write instead: `{ simply: "" }`.
	 */
	words?: Record<string, string>;
	/**
	 * The most words in a sentence, or false for any number.
	 * @default 35
	 */
	sentence?: number | false;
}

/** Code whose public names belong in the docs. */
export interface CoverageSource {
	/** A file or a pattern, such as `"../src/**\/*.php"`, from the folder of the config. */
	files: string;
	/** Finds a name, which stands between brackets, such as `"^function (\\w+)"`. */
	match?: string;
	/**
	 * Also count types and interfaces of TypeScript.
	 * @default false
	 */
	types?: boolean;
}

export interface SearchOptions {
	/** Groups of words that mean the same, such as `[["login", "signin"]]`. */
	synonyms?: string[][];
	/** Where readers can report a search without results. `{query}` becomes what they typed. */
	report?: string;
}

export interface SocialCardProps {
	site: SiteInfo;
	/** The page, or nothing for the picture of the whole site. */
	page?: Page;
	title: string;
	section?: string;
	description?: string;
	/** The accent colour of the light theme. */
	accent: string;
}

export interface AssistantLink {
	label: string;
	/** Address that starts a conversation; `{prompt}` becomes a question about the page. */
	href: string;
}

export type Assistant = "chatgpt" | "claude" | "perplexity" | AssistantLink;

/** @internal */
export const LOOKS = ["print"] as const;

export type Look = (typeof LOOKS)[number];

/** Who may read the site: crawlers that collect text for models, that build an index to answer from, and that get a page because someone asks. */
export interface AiCrawlerRules {
	/** @default true */
	training?: boolean;
	/** @default true */
	search?: boolean;
	/** @default true */
	assistants?: boolean;
	/** Exceptions by the name in `robots.txt`, such as `{ GPTBot: false }`. */
	bots?: Record<string, boolean>;
}

export type AiCrawlers = "allow" | "no-training" | "refuse" | AiCrawlerRules;

export interface WebMcpConfig {
	/** Token from Chrome's origin trial for WebMCP, or one for each address of the site. */
	originTrial: string | string[];
}

export interface BrowserAiConfig {
	/** "Key points of this page". */
	summary?: boolean;
	/** "Ask about these docs". */
	ask?: boolean;
}

export interface CloudflareConfig {
	/** Name of the Worker, in small letters, digits and dashes. By default the title of the site. */
	name?: string;
	/** Puts the site on the domain in `site`, which has to be at Cloudflare. */
	domain?: boolean;
	/** Search for AI agents at `/.well-known/search?q=`. On by default. */
	search?: boolean;
	/** MCP server at `/mcp`. On by default. */
	mcp?: boolean;
	/** Asks "Was this page helpful?" below each page, and keeps the answers in a D1 database. Off by default. */
	feedback?: boolean;
}

/** The service that counts visits. Nothing of it is loaded: a small script of our own sends it what happened, without cookies. */
export interface AnalyticsConfig {
	service: "plausible" | "umami" | "posthog";
	/** The domain in Plausible, the website ID in Umami, or the project token in PostHog. */
	id: string;
	/** Address of your own server, or `"https://eu.i.posthog.com"` for PostHog in Europe. By default that of the service itself. */
	server?: string;
}

/** Comments in GitHub Discussions, through giscus. `pancakemd add comments` fills this in. */
export interface CommentsConfig {
	/** Owner and name, such as `"acme/lantern"`. */
	repo: string;
	repoId: string;
	category: string;
	categoryId: string;
	/** On every page. By default only on posts with a date, and pages with `comments: true`. */
	everywhere?: boolean;
}

export interface UserConfig {
	/** Name of the site. Without it, the name in `package.json` or of the folder. */
	title?: string;
	/** One sentence, used in `llms.txt`. Without it, the description in `package.json`. */
	description?: string;
	/** Public address, such as `"https://docs.example.com"`. Needed for `sitemap.xml`, social cards and full links. Found by itself on Netlify and Vercel. */
	site?: string;
	/**
	 * Path of the site on that address, such as `"/lantern/"`.
	 * @default "/"
	 */
	base?: string;
	/** Old addresses and where they went: `{ "/old-page/": "/guide/new-page/" }`. Pages can use `redirectFrom` instead. */
	redirects?: Record<string, string>;
	/**
	 * Lead `/guide/install.html` to `/guide/install/`, for every page. For a site that had such addresses before.
	 * @default false
	 */
	redirectHtml?: boolean;
	/**
	 * Whether search engines may list the site. With `false`, every page asks them not to, and there is no sitemap.
	 * @default true
	 */
	searchEngines?: boolean;
	/**
	 * What `robots.txt` tells AI crawlers. `"allow"` welcomes them, `"no-training"` lets them answer questions but not
	 * train models, and `"refuse"` asks all of them to stay away. An object decides per purpose and per crawler:
	 * `{ training: false, search: true, assistants: true, bots: { CCBot: true } }`.
	 * @default "allow"
	 */
	aiCrawlers?: AiCrawlers;
	/**
	 * Tools for AI agents in the browser, through WebMCP: search, read, list and open pages. Chrome only has WebMCP on
	 * sites with a token for its origin trial: `{ originTrial: "…" }`.
	 * @default true
	 */
	webmcp?: boolean | WebMcpConfig;
	/**
	 * Lets readers ask questions and get the key points of a page from the AI that is built into Chrome. It runs on
	 * their own device. Use `{ ask: true }` or `{ summary: true }` for one of the two. Needs `llms`.
	 * @default false
	 */
	browserAi?: boolean | BrowserAiConfig;
	/**
	 * Publishes `ard.json` and a skill, with which AI agents and their registries find these docs. Needs `site` and `llms`.
	 * Off by itself when `aiCrawlers` refuses assistants.
	 * @default true
	 */
	agentCatalog?: boolean;
	/**
	 * Publishes the key that lets `pancakemd indexnow` tell Bing and other search engines which pages changed. Needs `site`.
	 * @default false
	 */
	indexNow?: boolean;
	/**
	 * Makes the site ready for `npx wrangler deploy` to Cloudflare Workers, with what a server there can add: a search for AI
	 * agents, an MCP server, and videos that play in Safari. An object changes parts of it, such as
	 * `{ name: "my-docs", domain: true, feedback: true }`. Other hosts ignore it.
	 * @default false
	 */
	cloudflare?: boolean | CloudflareConfig;
	/**
	 * Pictures for shared links: `"site"` draws one for the whole site, `true` one for every page, `false` none. Needs `site`.
	 * @default "site"
	 */
	socialImages?: boolean | "site";
	/**
	 * AI assistants in the menu next to "Copy page". Needs `site`. Use `[]` for none.
	 * @default ["chatgpt", "claude", "perplexity"]
	 */
	assistants?: Assistant[];
	/**
	 * Address that gets the answers to "Was this page helpful?", as a form with `page`, `helpful` and `message`.
	 * Without it, pages do not ask.
	 */
	feedback?: string;
	/**
	 * Count visits with Plausible, Umami or PostHog, without cookies and without their script:
	 * `{ service: "plausible", id: "docs.example.com" }`. `pancakemd add plausible` fills it in.
	 */
	analytics?: AnalyticsConfig;
	/**
	 * A discussion on GitHub below posts. `pancakemd add comments` fills it in, because giscus needs two codes of your repository.
	 */
	comments?: CommentsConfig;
	/**
	 * One page with all pages, at `/print/`, to print or to save as a PDF.
	 * @default false
	 */
	printPage?: boolean;
	/**
	 * Keep every page in the browser of the reader, so that the site opens without a connection.
	 * @default false
	 */
	offline?: boolean;
	/**
	 * Put the styles in the pages themselves, so that a first visit shows text without waiting for a second download.
	 * A page then takes about 55 kB more room on your host. By default only for sites of up to 2,000 pages.
	 */
	inlineStyles?: boolean;
	/** Extra tags for the head of every page, such as `[{ script: { src: "/stats.js", defer: true } }]`. */
	head?: HeadTag[];
	/** Image next to the name: a path in `content/`, or one for each theme. */
	logo?: string | LogoConfig;
	/** Another built-in look: `"print"` has serif headings, red links and square corners. Your own styles still win. */
	look?: Look;
	/** Links at the right of the header, such as your repository or chat. One with `items` instead of `href` opens a list of links. */
	links?: HeaderLink[];
	/** Text and columns of links at the bottom of every page. */
	footer?: SiteFooter;
	/** One line above the header. Readers can close it, and a new text shows again. */
	announcement?: string | Announcement;
	/**
	 * "Edit this page" links. Found from the git remote for GitHub, GitLab, Bitbucket and Codeberg.
	 * Use `false` to hide them, for example when the repository is private, or your own address with `{path}` in it.
	 */
	editLink?: boolean | string;
	/**
	 * Folder with pages. Without this option and folder, `docs/` is used, and otherwise the project itself.
	 * @default "content"
	 */
	content?: string;
	/**
	 * Folder for the build.
	 * @default "dist"
	 */
	out?: string;
	/**
	 * Folder with your components, styles and client scripts.
	 * @default "components"
	 */
	components?: string;
	/**
	 * File with values for `:var`.
	 * @default "variables.yml"
	 */
	variables?: string;
	/** What `pancakemd check --writing` looks for in your texts. */
	writing?: WritingOptions;
	/**
	 * The code that these docs explain, such as `"../src/index.ts"`. `pancakemd check --coverage` finds what it exports and no page mentions.
	 * It can read TypeScript, JavaScript, Python, Rust, Go, Ruby, Java and C#, and anything else with `match`.
	 */
	covers?: string | (string | CoverageSource)[];
	/**
	 * Packages with components, styles and options to build on, such as `"@acme/docs-theme"`, or a folder such as `"../shared"`.
	 * A later one wins over an earlier one, and your own files win over all of them.
	 */
	extends?: string | string[];
	/** More style files, from other folders. */
	styles?: string[];
	/** Component for a directive name, such as `{ price: "PriceTable" }`. */
	directives?: Record<string, string>;
	/** Your own frontmatter fields. With this set, every other unknown field is reported. */
	fields?: string[];
	/**
	 * Port for `dev` and `preview`.
	 * @default 4321
	 */
	port?: number;
	/** Options for code blocks and inline code. */
	code?: CodeConfig;
	/** Options for pages made from an OpenAPI file. */
	api?: ApiConfig;
	/**
	 * Builds the search index and shows the search box. An object sets more.
	 * @default true
	 */
	search?: boolean | SearchOptions;
	/**
	 * Writes a Markdown copy of every page, `llms.txt` and `llms-full.txt`.
	 * @default true
	 */
	llms?: boolean;
	/**
	 * Makes smaller WebP versions of images during a build.
	 * @default true
	 */
	images?: boolean;
	/**
	 * Order, groups and extra links in the sidebar of a section, where the folders are not enough:
	 * `{ guide: ["install", { label: "Help", items: ["faq"] }, "..."] }`. Pages you do not name keep their place at `"..."`.
	 * One list makes one sidebar for the whole site.
	 */
	nav?: NavEntry[] | Record<string, NavEntry[]>;
	/**
	 * Languages of the site, the main one first, such as `["en", "nl"]`.
	 * @default ["en"]
	 */
	languages?: (string | LanguageConfig)[];
	/**
	 * Versions from new to old. The one without `ref` is your content folder; the others come from git:
	 * `[{ label: "2.0" }, { label: "1.0", ref: "v1.0.3" }]`.
	 */
	versions?: (string | VersionConfig)[];
	/** Your own words for interface texts, per language: `{ en: { toc: "Contents" } }`. */
	text?: Record<string, { [key in TextKey]?: string }>;
	/**
	 * Names the people whose commits changed a page. Off by default, because it publishes their names.
	 * @default false
	 */
	contributors?: boolean;
	/**
	 * Shows the date of the last commit that changed a page.
	 * @default true
	 */
	lastUpdated?: boolean;
	/**
	 * Makes `"quotes"`, `...` and ` -- ` in the text look printed.
	 * @default true
	 */
	typography?: boolean;
	/**
	 * Marks the first use of each glossary term on a page. `autoTerms: false` in the frontmatter does the same for one page,
	 * and `mark: false` in a term keeps that term unmarked.
	 * @default true
	 */
	autoTerms?: boolean;
	/**
	 * Reads `$x^2$` and `$$x^2$$` as formulas in LaTeX. Default false, so that a `$` stays a `$`.
	 * `{ macros: { R: "\\mathbb{R}" } }` also adds commands of your own.
	 */
	math?: boolean | { macros?: Record<string, string> };
}
