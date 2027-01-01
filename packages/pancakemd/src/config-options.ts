import { readFileSync } from "node:fs";
import { type Misfit, SHAPES, type Shape, misfits } from "./config-shapes";
import type { Diagnostic } from "./diagnostics";
import { DOCS } from "./docs-links";
import { nearest, renamed } from "./suggest";
import { LOOKS, SAMPLE_LANGUAGES, type SiteLink, type UserConfig } from "./types";

export interface OptionKind {
	/** Ends the sentence "title needs …". */
	expected: string;
	accepts(value: unknown): boolean;
}

const text: OptionKind = { expected: 'a text, such as "docs"', accepts: (value) => typeof value === "string" };
const flag: OptionKind = { expected: "true or false", accepts: (value) => typeof value === "boolean" };
const texts: OptionKind = {
	expected: 'a list of texts, such as ["a.css"]',
	accepts: (value) => Array.isArray(value) && value.every((item) => typeof item === "string"),
};
const packages: OptionKind = {
	expected: 'the name of a package, or a list of them, such as ["@acme/docs-theme"]',
	accepts: (value) => text.accepts(value) || texts.accepts(value),
};
const names: OptionKind = {
	expected: 'an object with texts, such as { hint: "Aside" }',
	accepts: (value) =>
		typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string"),
};
const port: OptionKind = {
	expected: "a whole number from 1 to 65535",
	accepts: (value) => Number.isInteger(value) && Number(value) > 0 && Number(value) < 65536,
};
const origin: OptionKind = {
	expected: 'a full address, such as "https://docs.example.com"',
	accepts: (value) => typeof value === "string" && /^https?:\/\/[^/\s]+/.test(value),
};

const logo: OptionKind = {
	expected: 'an image path, or one for each theme: { light: "logo.svg", dark: "logo-dark.svg" }',
	accepts: (value) => text.accepts(value) || (names.accepts({ ...Object(value), replacesTitle: "" }) && "light" in Object(value) && "dark" in Object(value)),
};
const look: OptionKind = {
	expected: LOOKS.map((name) => `"${name}"`).join(" or "),
	accepts: (value) => LOOKS.some((name) => name === value),
};
const isLink = (link: Partial<SiteLink> | null) => text.accepts(link?.label) && text.accepts(link?.href);
const links: OptionKind = {
	expected: 'a list of links, such as [{ label: "GitHub", href: "https://github.com/me/docs" }], or with items instead of href for a menu',
	accepts: (value) =>
		Array.isArray(value) &&
		value.every((link) => isLink(link) || (text.accepts(link?.label) && link.href === undefined && Array.isArray(link.items) && link.items.every(isLink))),
};

const footer: OptionKind = {
	expected: 'an object such as { text: "MIT licence", columns: [{ title: "More", links: [] }] }',
	accepts: (value) => typeof value === "object" && value !== null && !Array.isArray(value),
};
const announcement: OptionKind = {
	expected: 'a text, or { text: "Version 2 is out", href: "/blog/" }',
	accepts: (value) => text.accepts(value) || text.accepts(Object(value).text),
};
const editLink: OptionKind = {
	expected: "true, false, or an address with {path} in it",
	accepts: (value) => flag.accepts(value) || (typeof value === "string" && value.includes("{path}")),
};

const nav: OptionKind = {
	expected: 'a list of pages, or one for each section, such as { guide: ["install", { label: "Help", items: ["faq"] }, "..."] }',
	accepts: (value) => isNavList(value) || (footer.accepts(value) && Object.values(Object(value)).every(isNavList)),
};
const languages: OptionKind = {
	expected: 'a list such as ["en", "nl"]',
	accepts: (value) => Array.isArray(value) && value.every((item) => text.accepts(item) || text.accepts(Object(item).code)),
};
const versions: OptionKind = {
	expected: 'a list such as [{ label: "2.0" }, { label: "1.0", ref: "v1.0.3" }]',
	accepts: (value) => Array.isArray(value) && value.every((item) => text.accepts(item) || names.accepts(item)),
};
const words: OptionKind = {
	expected: 'texts per language, such as { en: { toc: "Contents" } }',
	accepts: (value) => typeof value === "object" && value !== null && Object.values(value).every(names.accepts),
};

const covers: OptionKind = {
	expected: 'a file such as "../src/index.ts", or a list of files and { files: "../src/*.php", match: "^function (\\\\w+)" }',
	accepts: (value) => text.accepts(value) || (Array.isArray(value) && value.every((item) => text.accepts(item) || (text.accepts(Object(item).files) && text.accepts(Object(item).match ?? "") && flag.accepts(Object(item).types ?? false)))),
};
const writing: OptionKind = {
	expected: 'an object such as { words: { utilize: "use" }, sentence: 30 }',
	accepts: (value) => {
		const { words = {}, sentence = false } = Object(value);
		return footer.accepts(value) && names.accepts(words) && (sentence === false || (Number.isInteger(sentence) && sentence > 0));
	},
};

const codeOptions: OptionKind = {
	expected: 'an object such as { light: "github-light", dark: "github-dark" }',
	accepts: (value) => {
		const { links, run, ...themes } = Object(value);
		return [themes, links, run].every((part) => part === undefined || names.accepts(part));
	},
};
const api: OptionKind = {
	expected: `an object such as { console: false, samples: ${JSON.stringify(SAMPLE_LANGUAGES)} }`,
	accepts: (value) => {
		const { console: hasConsole = false, samples = [], ...others } = Object(value);
		const areKnown = Array.isArray(samples) && samples.every((name) => SAMPLE_LANGUAGES.includes(name));
		return footer.accepts(value) && flag.accepts(hasConsole) && areKnown && Object.keys(others).length === 0;
	},
};
const search: OptionKind = {
	expected: 'true, false or an object such as { synonyms: [["login", "signin"]] }',
	accepts: (value) => {
		const { synonyms = [], report = "" } = Object(value);
		return flag.accepts(value) || (footer.accepts(value) && text.accepts(report) && Array.isArray(synonyms) && synonyms.every(texts.accepts));
	},
};

const head: OptionKind = {
	expected: 'a list of tags, such as [{ script: { src: "/stats.js", defer: true } }]',
	accepts: (value) => Array.isArray(value) && value.every((item) => typeof item === "object" && Object.keys(Object(item)).length === 1),
};
const ASSISTANTS = ["chatgpt", "claude", "perplexity"];
const assistants: OptionKind = {
	expected: `a list with ${ASSISTANTS.join(", ")} or { label: "Ours", href: "https://example.com/?q={prompt}" }`,
	accepts: (value) =>
		Array.isArray(value) && value.every((item) => ASSISTANTS.includes(item) || (text.accepts(Object(item).label) && text.accepts(Object(item).href))),
};
const feedback: OptionKind = {
	expected: 'an address such as "https://example.com/feedback" or "/api/feedback"',
	accepts: (value) => typeof value === "string" && /^(https?:\/\/[^/]|\/)/.test(value),
};
const SERVER = /^https?:\/\/[^/]+$/;
const analytics: OptionKind = {
	expected: 'an object such as { service: "plausible", id: "docs.example.com" }, with plausible, umami or posthog',
	accepts: (value) => {
		const { service, id, server = "https://example.com" } = Object(value);
		return ["plausible", "umami", "posthog"].includes(service) && text.accepts(id) && SERVER.test(String(server));
	},
};
const comments: OptionKind = {
	expected: "an object with repo, repoId, category and categoryId, which pancakemd add comments fills in",
	accepts: (value) => {
		const { repo, repoId, category, categoryId, everywhere = false } = Object(value);
		return /^[\w.-]+\/[\w.-]+$/.test(String(repo)) && [repoId, category, categoryId].every(text.accepts) && flag.accepts(everywhere);
	},
};
const socialImages: OptionKind = { expected: 'true, false or "site"', accepts: (value) => flag.accepts(value) || value === "site" };
const redirects: OptionKind = { expected: 'old and new addresses, such as { "/old/": "/new/" }', accepts: names.accepts };
const crawlers: OptionKind = {
	expected: '"allow", "no-training", "refuse" or an object such as { training: false, bots: { CCBot: true } }',
	accepts: (value) => {
		const { bots = {}, ...purposes } = Object(value);
		return ["allow", "no-training", "refuse"].includes(value as string) || (flags(purposes) && footer.accepts(value) && footer.accepts(bots) && flags(bots));
	},
};
const webmcp: OptionKind = {
	expected: 'true, false or { originTrial: "the token" }',
	accepts: (value) => flag.accepts(value) || text.accepts(Object(value).originTrial) || texts.accepts(Object(value).originTrial),
};
const browserAi: OptionKind = {
	expected: "true, false or an object such as { summary: true, ask: false }",
	accepts: (value) => flag.accepts(value) || (footer.accepts(value) && flags(value as object)),
};

const cloudflare: OptionKind = {
	expected: 'true, false or an object such as { name: "my-docs", feedback: true }',
	accepts: (value) => {
		const { name = "docs", ...others } = Object(value);
		return flag.accepts(value) || (footer.accepts(value) && /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(String(name)) && flags(others));
	},
};

const math: OptionKind = {
	expected: 'true, false, or { macros: { R: "\\\\mathbb{R}" } }',
	accepts: (value) => flag.accepts(value) || (typeof value === "object" && value !== null && names.accepts(Object(value).macros ?? {})),
};

/** Every option with what it takes. The type makes a new option in UserConfig without a line here an error. */
export const CONFIG_OPTIONS: Record<keyof UserConfig, OptionKind> = {
	title: text,
	description: text,
	site: origin,
	base: text,
	head,
	assistants,
	feedback,
	analytics,
	comments,
	printPage: flag,
	offline: flag,
	inlineStyles: flag,
	socialImages,
	redirects,
	redirectHtml: flag,
	searchEngines: flag,
	aiCrawlers: crawlers,
	webmcp,
	browserAi,
	agentCatalog: flag,
	indexNow: flag,
	cloudflare,
	logo,
	look,
	links,
	footer,
	announcement,
	editLink,
	content: text,
	out: text,
	components: text,
	variables: text,
	writing,
	covers,
	extends: packages,
	styles: texts,
	directives: names,
	fields: texts,
	port,
	search,
	llms: flag,
	images: flag,
	lastUpdated: flag,
	typography: flag,
	autoTerms: flag,
	math,
	contributors: flag,
	nav,
	languages,
	versions,
	text: words,
	code: codeOptions,
	api,
};

function flags(value: object): boolean {
	return Object.values(value).every((item) => typeof item === "boolean");
}

function isNavList(value: unknown): boolean {
	return Array.isArray(value) && value.every(isNavEntry);
}

function isNavEntry(value: unknown): boolean {
	const { label, href, items } = Object(value);
	const isLabelled = text.accepts(label) || names.accepts(label);
	return text.accepts(value) || (isLabelled && (items === undefined ? text.accepts(href) : href === undefined && isNavList(items)));
}

/** What people look for who know another tool, and where it is here. */
const ELSEWHERE: Record<string, string> = {
	url: "The address of the site goes in site",
	siteUrl: "The address of the site goes in site",
	site_url: "The address of the site goes in site",
	siteMetadata: "Its parts are options by themselves: title, description and site",
	name: "The name of the site goes in title",
	tagline: "That text goes in description",
	baseUrl: "A site in a folder of its host has that folder in base",
	basePath: "A site in a folder of its host has that folder in base",
	srcDir: "The folder with your pages goes in content",
	docsDir: "The folder with your pages goes in content",
	outDir: "The folder for the built site goes in out",
	sidebar: "The order of the sidebar goes in nav. Without it, the folders make the sidebar",
	sidebars: "The order of the sidebar goes in nav. Without it, the folders make the sidebar",
	navigation: "The order of the sidebar goes in nav. Without it, the folders make the sidebar",
	navbar: "Links in the header go in links",
	social: "Links in the header go in links",
	locales: "The languages of a site go in languages",
	i18n: "The languages of a site go in languages",
	favicon: "Put icon.svg or icon.png in the folder with your pages",
	customCss: "Put your styles in components/theme.css, or name the files in styles",
	css: "Put your styles in components/theme.css, or name the files in styles",
	theme: "Colours and fonts go in components/theme.css, and look chooses another built-in look",
	themeConfig: "What is in it are options by themselves here, such as logo, links and footer",
	colors: "Colours go in components/theme.css",
	accent: "Colours go in components/theme.css: :root { --pc-accent: #b4541a; }",
};

export function checkConfig(config: object, file: string): Diagnostic[] {
	const entries = Object.entries(config).filter(([name]) => name !== "$schema");
	const lines = readFileSync(file, "utf8").split("\n");
	return entries.flatMap(([name, value]): Diagnostic[] => {
		const kind = CONFIG_OPTIONS[name as keyof UserConfig] as OptionKind | undefined;
		if (!kind) {
			const advice = Object.hasOwn(ELSEWHERE, name) ? ELSEWHERE[name] : undefined;
			const known = advice ? undefined : nearest(name, Object.keys(CONFIG_OPTIONS));
			const hint = advice ?? (known ? `Did you mean ${known}?` : `All options: ${DOCS}reference/config/`);
			return [{ level: "warning", code: "config/unknown-option", message: `unknown option ${name}`, file, near: name, hint, fix: known && known in config ? undefined : renamed(name, known, Object.keys(CONFIG_OPTIONS)) }];
		}
		if (value === undefined) {
			return [];
		}
		const isAccepted = kind.accepts(value);
		const inside = SHAPES[name] ? misplaced(name, value).map((found) => describe(found, name, isAccepted, file, lines)) : [];
		if (isAccepted || inside.length > 0) {
			return inside;
		}
		const message = `${name} needs ${kind.expected}, got ${shown(value)}`;
		return [{ level: "error", code: "config/wrong-type", message, file, near: name }];
	});
}

/** `nav` can have a list for each section, whose names are free. */
function misplaced(name: string, value: unknown): Misfit[] {
	const shape = SHAPES[name] as Shape;
	if (name !== "nav" || Array.isArray(value)) {
		return misfits(value, shape, name);
	}
	return Object.entries(Object(value)).flatMap(([section, list]) => misfits(list, shape, `nav.${section}`));
}

function describe(found: Misfit, option: string, isAccepted: boolean, file: string, lines: string[]): Diagnostic {
	const { path, name, isMissing, hint } = found;
	const message = isMissing ? `${path} has no ${name}` : `${path} has an unknown name ${name}`;
	const level = isAccepted ? "warning" : "error";
	const place = isMissing ? undefined : placeOf(name, option, lines);
	return { level, code: isMissing ? "config/missing-name" : "config/unknown-name", message, file, near: option, hint, ...place };
}

/** The first line with a name, from the line where its option starts. */
function placeOf(name: string, option: string, lines: string[]): { line: number; column: number } | undefined {
	const at = (text: string) => new RegExp(`(?<![\\w-])["']?${text.replace(/\W/g, "\\$&")}["']?\\s*:`);
	const start = lines.findIndex((line) => at(option).test(line));
	const line = lines.findIndex((text, i) => i >= start && at(name).test(text));
	return start < 0 || line < 0 ? undefined : { line: line + 1, column: (lines[line] ?? "").search(at(name)) + 1 };
}

function shown(value: unknown): string {
	const json = typeof value === "function" ? "a function" : (JSON.stringify(value) ?? String(value));
	return json.length > 40 ? `${json.slice(0, 40)}…` : json;
}
