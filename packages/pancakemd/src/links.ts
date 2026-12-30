import type { Page } from "./types";

/** The page of a folder, by the rules of the engine. */
const INDEX = /(?:^|\/)(?:(?:\(\d{1,3}\))?index|_index(?=\.md$)|[Rr][Ee][Aa][Dd][Mm][Ee])\.(?:mdx?|MD|markdown|[qRr]md|livemd)$/;

/** Address of the raw Markdown copy of a page. */
export function markdownHref(base: string, page: Pick<Page, "route" | "source">): string {
	const path = page.route.slice(1, -1);
	const isIndex = INDEX.test(page.source);
	return `${base}${[path, isIndex ? "index" : ""].filter(Boolean).join("/")}.md`;
}

/** Address to edit a page: the pattern from the site with the file of the page in it. */
export function editHref(pattern: string, source: string): string {
	const address = pattern.replace("{path}", source.split("/").map(encodeURIComponent).join("/"));
	return address.replace(/[^/]+\/\.\.\//g, "");
}
