import { ANSWER_PAGES, type Docs, copiesOf, withoutFiller } from "pancakemd/theme/lib/docs-tools";
import { createEngine } from "pancakemd/theme/lib/search-engine";
import { type ResolvedConfig, loadConfig } from "../config";
import { editionEngine, loadEdition, openEditions } from "../editions";
import { exportOptions } from "../special";

/** Gets one published file, such as `search/index.json`, or undefined when it does not exist. */
type Files = (file: string) => Promise<string | undefined>;

/** How long files are used before looking for changes. */
const LOCAL_FRESH = 5_000;
const HOSTED_FRESH = 300_000;
const TIMEOUT = 15_000;

export class NoDocsError extends Error {}

/** Reads a site folder, so pages that are not published yet are found too. */
export async function localDocs(root: string): Promise<Docs> {
	const config = await loadConfig(root);
	let files = exported(config);
	let loaded = performance.now();
	const get: Files = async (file) => files.get(file);
	const refresh = () => {
		if (performance.now() - loaded < LOCAL_FRESH) {
			return false;
		}
		files = exported(config);
		loaded = performance.now();
		return true;
	};
	return docs(config.title, config.base, get, refresh);
}

function exported(config: ResolvedConfig): Map<string, string> {
	const [edition] = openEditions({ ...config, lastUpdated: false, contributors: false }, false, []);
	if (!edition) {
		return new Map();
	}
	const { engine } = loadEdition(edition, editionEngine(edition, { images: false, drafts: false }));
	const options = { ...exportOptions({ ...config, llms: true }, engine), search: config.search ?? {}, sitemap: false };
	return new Map(JSON.parse(engine.export(JSON.stringify(options))) as [string, string][]);
}

/** Reads a published site, from the search index and the Markdown copies that every build has. */
export async function hostedDocs(address: string): Promise<Docs> {
	const home = new URL(address.endsWith("/") ? address : `${address}/`);
	let files = new Map<string, Promise<string | undefined>>();
	let loaded = performance.now();
	const get: Files = (file) => {
		const known = files.get(file);
		if (known) {
			return known;
		}
		const url = new URL(file, home);
		const pending = url.href.startsWith(home.href) ? download(url) : Promise.resolve(undefined);
		files.set(file, pending);
		pending.catch(() => files.delete(file));
		return pending;
	};
	const refresh = () => {
		if (performance.now() - loaded < HOSTED_FRESH) {
			return false;
		}
		files = new Map();
		loaded = performance.now();
		return true;
	};
	if (!(await get("search/index.json"))?.startsWith("{")) {
		throw new NoDocsError(`${home.href} is not a site built with PancakeMD, or its search is turned off`);
	}
	const title = /^# (.+)/m.exec((await get("llms.txt")) ?? "")?.[1] ?? home.hostname;
	return docs(title, home.pathname, get, refresh);
}

async function download(url: URL): Promise<string | undefined> {
	const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
	if (response.status === 404 || response.headers.get("content-type")?.startsWith("text/html")) {
		return undefined;
	}
	if (!response.ok) {
		throw new Error(`${url.href} answered ${response.status}`);
	}
	return response.text();
}

function docs(title: string, base: string, get: Files, refresh: () => boolean): Docs {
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
