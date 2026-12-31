import { ANSWER_PAGES, type Docs, copiesOf, withoutFiller } from "pancakemd/theme/lib/docs-tools";
import { createEngine } from "pancakemd/theme/lib/search-engine";

/** Gets one published file, such as `search/index.json`, or undefined when it does not exist. */
export type Files = (file: string) => Promise<string | undefined>;

/** The documentation in the files of a site. `refresh` tells whether they may have changed. This also runs on Cloudflare, so it can use nothing of Bun or Node. */
export function docsFrom(title: string, base: string, get: Files, refresh: () => boolean): Docs {
	const engine = createEngine(async (file) => {
		const text = await get(`search/${file}`);
		if (text === undefined) {
			throw new Error(`the search index has no ${file}`);
		}
		return file.endsWith(".json") ? JSON.parse(text) : text;
	});
	return {
		title,
		search: async (query) => {
			if (refresh()) {
				await engine.refresh();
			}
			return engine.search(withoutFiller(query), undefined, undefined, ANSWER_PAGES, true);
		},
		read: async (path) => {
			refresh();
			for (const file of copiesOf(path, base)) {
				const text = await get(file);
				if (text !== undefined) {
					return text;
				}
			}
			return undefined;
		},
	};
}
