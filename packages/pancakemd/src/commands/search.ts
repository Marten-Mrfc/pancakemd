import { type PageResult, type Results, createEngine } from "pancakemd/theme/lib/search-engine";
import { type ResolvedConfig, loadConfig } from "../config";
import { diagnosticPath } from "../diagnostics";
import { type Edition, type LoadedEdition, editionEngine, loadEdition, openEditions } from "../editions";
import { fileLink } from "../file-link";
import { banner, color, duration, info, plural, wrap } from "../log";
import { siteFiles } from "../mcp/docs";
import { displayPath } from "../paths";
import type { Diagnostic, Page } from "../types";

/** Readers rarely look further down the list. */
const SEEN = 3;

const NO_SEARCH = "Search is turned off in the config of this site";

/** Shows what readers get for some words, with the file behind each result. Says how many pages there were. */
export async function search(root: string, query: string, options: { json?: boolean; language?: string } = {}): Promise<number> {
	const config = await loadConfig(root);
	if (!options.json) {
		banner("search", root);
	}
	if (!config.search) {
		throw new Error(NO_SEARCH);
	}
	const editions = openEditions({ ...config, lastUpdated: false, contributors: false }, false, []).filter(({ checkout }) => !checkout);
	const edition = options.language === undefined ? editions[0] : editions.find(({ folder }) => folder === `${options.language}/`);
	if (!edition) {
		throw new Error(`This site has no pages in "${options.language}"`);
	}
	const loaded = loadEdition(Object.assign(edition, { index: 0 }), editionEngine(edition, { images: false, drafts: false }));
	const started = performance.now();
	const results = await searcher(config, loaded)(query);
	const took = performance.now() - started;
	const sources = new Map(pagesOf(loaded).map(({ route, source }) => [route, edition.folder + source]));
	const fileOf = ({ url }: PageResult) => sources.get(`/${url.replace(/#.*/, "")}`);
	if (options.json) {
		console.log(JSON.stringify(results.pages.map((page) => ({ title: page.title, heading: page.hits[0]?.heading || undefined, address: addressOf(page, edition), file: fileOf(page) })), null, 2));
		return results.pages.length;
	}
	print(results, edition, (page) => {
		const file = fileOf(page);
		return file && fileLink(displayPath(diagnosticPath(file, config.content)), diagnosticPath(file, config.content));
	});
	console.log(color.dim(`  ${plural(results.pages.length + results.more, "page")} in ${duration(took)}\n`));
	return results.pages.length;
}

/** Pages that do not come up first for the words that should find them: those in `searches`, and their own title. */
export async function searchProblems(config: ResolvedConfig, editions: LoadedEdition[]): Promise<{ problems: Diagnostic[]; note: string }> {
	if (!config.search) {
		throw new Error(NO_SEARCH);
	}
	const problems: Diagnostic[] = [];
	let tried = 0;
	for (const edition of editions) {
		const pages = pagesOf(edition).filter(({ fallback, origin, listing, draft, frontmatter }) => !fallback && !origin && !listing && !draft && frontmatter.search !== false && frontmatter.unlisted !== true);
		const titles = Map.groupBy(pages, ({ title }) => title.toLowerCase());
		const find = searcher(config, edition);
		const titleOf = new Map(pages.map(({ route, title }) => [route, title]));
		for (const page of pages) {
			const asked = [page.frontmatter.searches ?? []].flat().map(String);
			// Of pages with the same title only one can be first, and that is another problem.
			const own = titles.get(page.title.toLowerCase())?.length === 1 && page.route !== "/" ? [page.title] : [];
			for (const query of new Set([...asked, ...own])) {
				tried++;
				const routes = (await find(query)).pages.map(({ url }) => `/${url.replace(/#.*/, "")}`);
				const at = routes.indexOf(page.route);
				if (at >= 0 && at < SEEN) {
					continue;
				}
				const first = titleOf.get(routes[0] ?? "");
				const isTitle = !asked.includes(query);
				problems.push({
					level: "warning",
					code: "search/not-found",
					message: `${isTitle ? "its own title" : `"${query}"`} ${at < 0 ? "does not find this page" : `has this page at place ${at + 1}`}${first ? `. First is "${first}"` : ""}`,
					file: edition.folder + page.source,
					near: query,
					hint: isTitle ? "Give it a title that says what only this page is about, or a higher boost" : "Use these words in the title or a heading, or add the missing one to keywords",
				});
			}
		}
	}
	return { problems, note: `Tried ${tried} ${tried === 1 ? "search" : "searches"}` };
}

const pagesOf = ({ engine }: LoadedEdition) => engine.pages().map((json) => JSON.parse(json) as Page);

/** The search of the site itself, on an index in memory. */
function searcher(config: ResolvedConfig, { engine }: LoadedEdition): (query: string) => Promise<Results> {
	const files = siteFiles(config, engine);
	const { search: find } = createEngine(async (file) => {
		const text = files.get(`search/${file}`) ?? "{}";
		return file.endsWith(".json") ? JSON.parse(text) : text;
	});
	return (query) => find(query);
}

const addressOf = ({ url, hits }: PageResult, { config }: Edition) => config.base + (hits[0]?.url || url);

function print({ pages, more, corrected, missing, suggestions }: Results, edition: Edition, fileOf: (page: PageResult) => string | undefined): void {
	for (const { typed, used } of corrected) {
		info(`"${typed}" is nowhere, so this looks for "${used}"\n`);
	}
	if (missing.length > 0) {
		info(`No page has ${missing.map((word) => `"${word}"`).join(" and ")}\n`);
	}
	if (pages.length === 0) {
		info(`Nothing found${suggestions.length > 0 ? `. Words that look like it: ${suggestions.join(", ")}` : ""}\n`);
	}
	for (const [index, page] of pages.entries()) {
		const [hit] = page.hits;
		const number = `${index + 1}`.padStart(2);
		const excerpt = (hit?.excerpt ?? []).map(([text, isMarked]) => (isMarked ? color.accent(text) : text)).join("").replace(/\s+/g, " ").trim();
		console.log(`  ${color.dim(number)}  ${color.bold(page.title)}${hit?.heading ? ` ${color.dim("›")} ${hit.heading}` : ""}  ${color.dim(addressOf(page, edition))}`);
		if (excerpt) {
			console.log(`      ${wrap(excerpt, 6)}`);
		}
		const file = fileOf(page);
		if (file) {
			console.log(`      ${color.dim(file)}`);
		}
		console.log("");
	}
	if (more > 0) {
		info(`And ${plural(more, "page")} more\n`);
	}
}
