import type { ResolvedConfig } from "./config";
import type { ExportOptions } from "./native";
import { SLOT, flatten } from "./nav";
import { type NavSource, siteNavigation } from "./nav-config";
import type { Page, SiteInfo } from "./types";

export const NOT_FOUND_ROUTE = "/404/";

interface SpecialSource {
	engine: NavSource;
	config: ResolvedConfig;
	site: SiteInfo;
}

export function notFoundPage({ engine, config, site: { base, text } }: SpecialSource): string {
	const custom = engine.page(NOT_FOUND_ROUTE);
	if (custom) {
		return custom;
	}
	const page: Page = {
		source: "404",
		route: NOT_FOUND_ROUTE,
		category: null,
		title: text["notfound.title"] ?? "",
		titleSource: "file",
		description: null,
		excerpt: null,
		draft: false,
		frontmatter: {},
		headings: [],
		body: { html: SLOT, slots: [{ name: "NotFound", kind: "component", props: { base, pages: allPages(engine, config) } }] },
		lastUpdated: null,
		reading: { words: 0, minutes: 1 },
	};
	return JSON.stringify(page);
}

/** A page for newcomers, such as the first page of a wiki. */
const START = /^\/(?:home|introduction|intro|overview|welcome|start-here|getting-started)\/$/i;

/** Where the home address leads when the site has no home page: a page for newcomers, or else the first page in the sidebar. */
export function homeRedirect({ engine, config }: Omit<SpecialSource, "site">): string | undefined {
	if (engine.page("/")) {
		return undefined;
	}
	const pages = allPages(engine, config).map(([href]) => href);
	return pages.find((href) => START.test(href.slice(config.base.length - 1))) ?? pages[0];
}

function allPages(engine: NavSource, config: ResolvedConfig): [href: string, title: string][] {
	return Object.values(siteNavigation(engine, config).sidebars).flatMap((items) => flatten(items).map(({ href, title }): [string, string] => [href, title]));
}

export function exportOptions(config: ResolvedConfig, engine: NavSource): ExportOptions {
	return {
		title: config.title,
		description: config.description,
		site: config.site,
		search: config.search,
		markdown: config.llms,
		order: config.llms ? allPages(engine, config).map(([href]) => href) : [],
	};
}
