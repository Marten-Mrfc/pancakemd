import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ResolvedConfig } from "./config";
import { measuredLogo } from "./logo";
import { withBase } from "./renderer";
import { ASSET_PREFIX, DEV_STYLES, PUBLIC } from "./publish/names";
import { CATALOG, hasCatalog } from "./publish/agent-catalog";
import { THEME_COLOR, accentOf } from "./publish/theme-color";
import type { SiteIcon, SiteInfo, SiteLink } from "./types";

const SOCIAL_IMAGES = ["social.png", "social.jpg"];

const SCRIPT = `${ASSET_PREFIX}/client.js`;

export interface Published {
	styles: string;
	script: string;
	icons: SiteIcon[];
	themeColor: SiteInfo["themeColor"];
	cards: SiteInfo["cards"];
}

/** How pictures for shared links look, unless there is an address missing or a picture of the user. */
export function cardStyle(config: ResolvedConfig, styles: string): SiteInfo["cards"] {
	if (!config.site || !config.socialImages || (config.socialImages === "site" && ownSocialImage(config))) {
		return undefined;
	}
	return { each: config.socialImages === true, accent: accentOf(styles).light };
}

function ownSocialImage(config: ResolvedConfig): string | undefined {
	const name = SOCIAL_IMAGES.find((file) => existsSync(join(config.content, PUBLIC, file)));
	return name && `${config.base}${name}`;
}

/**
 * `published` has the addresses of what was built for this site. In dev the names of the styles and the script stay the same.
 * `original` is the site that this one translates.
 */
export function siteInfo(config: ResolvedConfig, dev: boolean, published: Partial<Published> = {}, original?: SiteInfo): SiteInfo {
	const [language] = config.languages;
	if (!language) {
		throw new Error("a site needs at least one language");
	}
	const folder = (published.script ?? SCRIPT).replace(/[^/]*$/, "");
	const scripts = language.main ? ["client.js"] : [textFile(language.code), "client.js"];
	return {
		title: config.title,
		description: config.description,
		origin: config.site,
		assistants: config.assistants,
		agentSearch: agentSearch(config, dev),
		feedback: config.feedback ?? config.cloudflare?.feedback,
		analytics: config.analytics,
		comments: config.comments,
		printPage: config.printPage && !dev,
		offline: config.offline && !dev,
		searchEngines: config.searchEngines,
		training: config.aiCrawlers.training,
		webmcp: config.webmcp ? [config.search && "search", config.llms && "read"].filter(Boolean).join(" ") : undefined,
		originTrials: config.originTrials,
		browserAi: config.browserAi,
		catalog: hasCatalog(config) && !dev ? `${config.siteBase}${CATALOG}` : undefined,
		head: config.head,
		icons: published.icons ?? [],
		themeColor: published.themeColor ?? THEME_COLOR,
		socialImage: ownSocialImage(config) ?? original?.socialImage,
		cards: published.cards,
		base: config.base,
		root: config.siteBase,
		dev,
		search: Boolean(config.search),
		markdown: config.llms,
		lastUpdated: config.lastUpdated,
		styles: (published.styles ? [published.styles] : Object.values(DEV_STYLES)).map((path) => withBase(config.siteBase, `/${path}`)),
		contributors: config.contributors,
		logo: measuredLogo(config, dev),
		links: config.links.map((link) => ("items" in link ? { ...link, items: linksAt(config.siteBase, link.items) } : linkAt(config.siteBase, link))),
		footer: config.footer && {
			...config.footer,
			columns: config.footer.columns?.map((column) => ({ ...column, links: linksAt(config.siteBase, column.links) })),
		},
		announcement: config.announcement?.href
			? { ...config.announcement, href: addressAt(config.siteBase, config.announcement.href) }
			: config.announcement,
		editLink: config.editLink,
		language: { code: language.code, label: language.label, dir: language.dir },
		text: language.text,
		scripts: scripts.map((name) => withBase(config.siteBase, `/${folder}${name}`)),
	};
}

/** It searches the original in its newest version, so only pages of that name it. */
function agentSearch({ site, base, siteBase, cloudflare }: ResolvedConfig, dev: boolean): string | undefined {
	return site && cloudflare?.search && base === siteBase && !dev ? `${site}${cloudflare.search}?q={query}` : undefined;
}

function linksAt(base: string, links: SiteLink[]): SiteLink[] {
	return links.map((link) => linkAt(base, link));
}

function linkAt(base: string, link: SiteLink): SiteLink {
	return { ...link, href: addressAt(base, link.href) };
}

/** The config names pages from the root of the site, wherever the site is. An address that has the base already keeps it. */
function addressAt(base: string, href: string): string {
	return /^\/(?!\/)/.test(href) && !`${href}/`.startsWith(base) ? withBase(base, href) : href;
}

/** Script with the interface texts of a language other than the main one, whose texts are in client.js. */
export function textFile(code: string): string {
	return `text.${code}.js`;
}
