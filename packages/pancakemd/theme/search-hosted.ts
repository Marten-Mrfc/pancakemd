import { mark, type PageResult, type Results } from "./search-engine";
import { words } from "./search-words";

/** One page found by a search service of your own. */
export interface HostedPage {
	title: string;
	/** Address on this site or elsewhere. */
	url: string;
	/** Where the page sits, such as `["Guide", "Setup"]`. */
	trail?: string[];
	/** Text shown under the title. */
	text?: string;
	/** Headings on the page that match. */
	sections?: { heading: string; url: string; text?: string }[];
}

export type HostedSearch = (text: string) => HostedPage[] | Promise<HostedPage[]>;

/** Asks the service and shows its pages the way results of the built-in index look. */
export async function hostedResults(search: HostedSearch, text: string, base: string): Promise<Results> {
	const typed = new Set(words(text).map((word) => word.term));
	const pages = (await search(text)).map(({ title, url, trail = [], text: own = "", sections = [] }): PageResult => {
		const parts = [{ heading: "", url, text: own }, ...sections];
		const hits = parts.map((part, section) => ({
			section,
			url: local(part.url, base),
			heading: part.heading,
			excerpt: mark(part.text ?? "", typed),
			code: false,
		}));
		return { title, trail, url: local(url, base), hits };
	});
	return { pages, more: 0, areas: [], matched: typed, query: text, corrected: [], partial: false, missing: [], suggestions: [] };
}

/** An address on this site without the base path, as in the index, so that recent pages work. One that runs a script is left out. */
function local(url: string, base: string): string {
	const full = new URL(url, location.origin + base);
	if (!/^https?:$/.test(full.protocol)) {
		return "";
	}
	const here = full.origin === location.origin && full.pathname.startsWith(base);
	return here ? full.pathname.slice(base.length) + full.search + full.hash : full.href;
}
