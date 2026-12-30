import { ANSWER_PAGES, type Docs, copiesOf, withoutFiller } from "./docs-tools";
import { createEngine, filesIn } from "./search-engine";

export class NoPageError extends Error {}

/** The documentation around the page that is open, from the search index and the Markdown copies that the build made. */
export function browserDocs(): Docs {
	const base = siteBase();
	const engine = createEngine(filesIn(`${base}search/`));
	return {
		title: document.querySelector<HTMLMetaElement>('meta[property="og:site_name"]')?.content || document.title,
		search: (query) => engine.search(withoutFiller(query), undefined, undefined, ANSWER_PAGES, true),
		read: async (path) => {
			const inside = new URL(addressOf(path)).pathname;
			for (const file of copiesOf(inside, base)) {
				const text = await markdownAt(`${base}${file}`);
				if (text !== undefined) {
					return text;
				}
			}
			return undefined;
		},
	};
}

/** The Markdown of the page that is open. Undefined when its writer keeps that away from assistants. */
export async function currentMarkdown(): Promise<string | undefined> {
	const copy = document.querySelector<HTMLLinkElement>('link[rel="alternate"][type="text/markdown"]')?.href;
	return copy === undefined ? undefined : markdownAt(copy);
}

export function siteBase(): string {
	return document.documentElement.dataset.pcBase ?? "/";
}

/** The full address of a page of this site, by a path with or without the base, or by its address. */
export function addressOf(path: string): string {
	const base = siteBase();
	const given = path.trim();
	const isFull = /^[a-z][a-z\d+.-]*:|^\/\//i.test(given);
	const rooted = given.startsWith("/") ? given : `/${given}`;
	const url = new URL(isFull ? given : `${rooted}/`.startsWith(base) ? rooted : `${base}${rooted.slice(1)}`, location.origin);
	if (url.origin !== location.origin || !`${url.pathname}/`.startsWith(base)) {
		throw new NoPageError(`${path} is not a page of this documentation.`);
	}
	return url.href;
}

/** A host can answer with its page for a missing file, so only text counts. */
async function markdownAt(address: string): Promise<string | undefined> {
	const response = await fetch(address);
	return response.ok && !response.headers.get("content-type")?.startsWith("text/html") ? response.text() : undefined;
}
