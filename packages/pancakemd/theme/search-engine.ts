import { distance, fold, isFiller, isStopword, stems, type Word, words } from "./search-words";

type Section = [anchor: string, heading: string, text: string, code?: string];
type PageFile = [url: string, title: string, trail: string[], sections: Section[]];
type Shard = Record<string, number[]>;

export interface Manifest {
	version: string;
	/** Number of pages. */
	count: number;
	shards: string[];
	/** Top-level folders of the site. */
	areas: [id: string, title: string][];
	/** The area of each page, -1 for a page at the top, as runs of pages in order. */
	runs: [area: number, pages: number][];
	boosts: Record<string, number>;
	/** The first pages outside any folder. */
	start: [url: string, title: string][];
	synonyms: string[][];
	report: string | null;
}

/** Gets a file of the search index: text for `words.txt`, JSON for the others. Without a version it must be fresh. */
export type Load = (file: string, version?: string) => Promise<unknown>;

/** The files of an index on the web. */
export function filesIn(folder: string): Load {
	return async (file, version) => {
		const response = await (version ? fetch(`${folder}${file}?v=${version}`) : fetch(folder + file, { cache: "no-cache" }));
		if (!response.ok) {
			throw new Error(`${response.status} for ${folder}${file}`);
		}
		return file.endsWith(".txt") ? response.text() : response.json();
	};
}

export interface Hit {
	/** Position on the page; 0 is the part before the first heading. */
	section: number;
	/** Address without the base path, with the anchor. */
	url: string;
	/** Empty for the page itself. */
	heading: string;
	excerpt: Piece[];
	/** The excerpt comes from a code block. */
	code: boolean;
}

export interface PageResult {
	title: string;
	trail: string[];
	url: string;
	hits: Hit[];
}

/** A top-level folder of the site with pages that match. */
export interface Area {
	id: string;
	title: string;
	count: number;
}

export interface Results {
	pages: PageResult[];
	/** How many pages match but are not in `pages`. */
	more: number;
	/** Where the matches are, in the order of the site. */
	areas: Area[];
	/** Words of the index that matched, for highlighting. */
	matched: Set<string>;
	/** What was searched for, with typing errors replaced. */
	query: string;
	/** Typed words that are not on the site, with the words used instead. */
	corrected: { typed: string; used: string }[];
	/** No page has all the words, so these pages have most of them. */
	partial: boolean;
	/** Typed words that none of the results has. */
	missing: string[];
	/** Words that look a little like what was typed, when nothing was found. */
	suggestions: string[];
}

export type Piece = [text: string, marked: boolean];

interface Unit {
	terms: string[];
	typed: string;
	last: boolean;
}

interface Scored {
	section: number;
	score: number;
	units: Set<number>;
	/** Scores of words in the title, by unit. Only for the page itself. */
	title: Map<number, number>;
}

export const PAGES = 8;
const HITS = 4;
const SAME_STEM = 0.85;
const SYNONYM = 0.8;
const TYPO = 0.6;
const CATEGORY_LIFT = 1.15;
/** More than this is a word in the title or keywords. */
const BODY_WEIGHT = 4;
/** The word in a shard that stands for every longer word in a title. */
const REST = "*";
const EXCERPT = 170;
/** From this many words on, a page may miss some. With more, words such as "how" and "my" do not count. */
const SHORT = 3;
/** The part of a question, by how rare its words are, that a page must have. */
const ENOUGH = 0.5;

export function createEngine(load: Load) {
	let manifest: Promise<Manifest> | undefined;
	let version = "";
	let files = new Map<string, Promise<unknown>>();

	/** Gets the list of pages again, so that a page that stays open finds what was published since. */
	function refresh(): Promise<Manifest> {
		const pending = (load("index.json") as Promise<Manifest>).then((next) => {
			if (next.version !== version) {
				version = next.version;
				files = new Map();
			}
			return next;
		});
		const before = manifest;
		manifest = pending.catch((error) => {
			manifest = before;
			if (before) {
				return before;
			}
			throw error;
		});
		return manifest;
	}

	const index = () => manifest ?? refresh();

	function file<T>(name: string): Promise<T> {
		let pending = files.get(name);
		if (!pending) {
			pending = load(name, version);
			files.set(name, pending);
			const from = files;
			pending.catch(() => from.delete(name));
		}
		return pending as Promise<T>;
	}

	/** The place of the shard with a word, -1 when there is none. */
	async function shardFor(word: string): Promise<number> {
		const { shards } = await index();
		let best = -1;
		shards.forEach((prefix, i) => {
			if (word.startsWith(prefix) && prefix.length > (shards[best]?.length ?? 0)) {
				best = i;
			}
		});
		return best;
	}

	const vocabulary = () => file<string>("words.txt").then((text) => text.split("\n"));

	async function lookUp(typed: string, factor: number): Promise<Map<string, [quality: number, postings: number[]]>> {
		const roots = stems(typed);
		const found = new Map<string, [number, number[]]>();
		const { shards } = await index();
		for (const at of new Set(await Promise.all(roots.map(shardFor)))) {
			const shard = at < 0 ? {} : await file<Shard>(`t/${at}.json`);
			if (shards[at] === typed && shard[REST]) {
				found.set(typed + REST, [factor, shard[REST]]);
			}
			for (const word in shard) {
				const quality = similarity(typed, roots, word);
				if (quality > 0) {
					found.set(word, [quality * factor, shard[word] as number[]]);
				}
			}
		}
		return found;
	}

	async function resolve(unit: Unit, synonyms: Map<string, string[]>) {
		for (const term of unit.terms) {
			const found = await lookUp(term, 1);
			for (const other of synonyms.get(term) ?? []) {
				for (const [word, match] of await lookUp(other, SYNONYM)) {
					if (match[0] >= SYNONYM * SAME_STEM && !found.has(word)) {
						found.set(word, match);
					}
				}
			}
			if (found.size > 0) {
				return { found };
			}
		}
		const typed = unit.terms[0] ?? "";
		const limit = typed.length >= 8 ? 2 : 1;
		const [used] = typed.length >= 4 && /^\p{L}/u.test(typed) ? closest(typed, await vocabulary(), limit, unit.last) : [];
		return used ? { found: await lookUp(used, TYPO), corrected: { typed: unit.typed, used } } : { found: new Map<string, [number, number[]]>() };
	}

	/** Pages of `category` get a small lift; with `only` the others are left out, unless it has no matches. */
	async function search(input: string, category?: string, only?: string, limit = PAGES, loose = false): Promise<Results> {
		const { count, areas, runs, boosts, synonyms } = await index();
		const typed = toUnits(input);
		const units = typed.length > SHORT ? telling(typed) : typed;
		const results: Results = { pages: [], more: 0, areas: [], matched: new Set(), query: input.trim(), corrected: [], partial: false, missing: [], suggestions: [] };
		if (units.length === 0) {
			return results;
		}
		const groups = synonymMap(synonyms);
		const resolved = await Promise.all(units.map((unit) => resolve(unit, groups)));
		const required = units.flatMap((unit, u) => (isStopword(unit.terms[0] ?? "") ? [] : [u]));
		const needed = required.length > 0 ? required : units.map((_, u) => u);
		const docs = new Map<number, Map<number, Scored>>();
		const best = new Map<number, number[]>();
		const rarities: number[] = [];
		resolved.forEach(({ found, corrected }, u) => {
			if (corrected) {
				results.corrected.push(corrected);
			}
			const counts = needed.includes(u);
			const weights = unitWeights(found);
			if (counts) {
				for (const word of found.keys()) {
					results.matched.add(word);
				}
			}
			const rarity = weights.size > 0 ? Math.log(1 + count / weights.size) : 0;
			rarities[u] = rarity;
			for (const [doc, sections] of weights) {
				const scored = docs.get(doc) ?? new Map<number, Scored>();
				docs.set(doc, scored);
				const tops = best.get(doc) ?? units.map(() => 0);
				best.set(doc, tops);
				for (const [section, weight] of sections) {
					const hit = scored.get(section) ?? { section, score: 0, units: new Set<number>(), title: new Map<number, number>() };
					scored.set(section, hit);
					hit.score += weight * rarity;
					if (section === 0 && weight > BODY_WEIGHT) {
						hit.title.set(u, weight * rarity);
					}
					if (counts) {
						hit.units.add(u);
					}
					tops[u] = Math.max(tops[u] as number, weight * rarity);
				}
			}
		});

		const coverage = (doc: number) => needed.filter((u) => (best.get(doc)?.[u] ?? 0) > 0).length;
		const share = (doc: number) => needed.reduce((sum, u) => sum + ((best.get(doc)?.[u] ?? 0) > 0 ? (rarities[u] ?? 0) : 0), 0);
		const most = Math.max(0, ...[...docs.keys()].map(coverage));
		if (most === 0) {
			results.suggestions = await suggest(units);
			return results;
		}
		results.query = results.corrected.reduce((text, { typed, used }) => text.replace(typed, used), results.query);
		const areaOf = areaFinder(runs);
		const long = needed.length >= SHORT || units.length < typed.length;
		const top = Math.max(...[...docs.keys()].map(share));
		const complete = [...docs].filter(([doc]) => long ? share(doc) >= top * ENOUGH : coverage(doc) >= (loose ? most / 2 : most));
		results.areas = toAreas(areas, complete.map(([doc]) => areaOf(doc)));
		const limited = results.areas.some((area) => area.id === only);
		const chosen = complete.filter(([doc]) => !limited || areas[areaOf(doc)]?.[0] === only);
		results.more = Math.max(0, chosen.length - limit);
		const ranked = chosen
			.map(([doc, sections]) => {
				inheritTitle(sections);
				const hits = [...sections.values()]
					.map((hit) => ({ ...hit, score: (hit.score * hit.units.size) / needed.length }))
					.sort((a, b) => b.score - a.score || a.section - b.section);
				const whole = (best.get(doc) ?? []).reduce((sum, score) => sum + score, 0);
				const lift = areas[areaOf(doc)]?.[0] === category ? CATEGORY_LIFT : 1;
				return { doc, hits, score: ((hits[0]?.score ?? 0) + whole / 2) * (boosts[doc] ?? 1) * lift * (long ? share(doc) / top : coverage(doc) / most) };
			})
			.sort((a, b) => b.score - a.score || a.doc - b.doc)
			.slice(0, limit);
		if (most < needed.length) {
			results.partial = true;
			const has = (u: number) => ranked.some(({ doc }) => (best.get(doc)?.[u] ?? 0) > 0);
			results.missing = needed.filter((u) => !has(u)).map((u) => (units[u] as Unit).typed);
		}
		await addLongerWords(results.matched, ranked.map(({ doc }) => doc));
		results.pages = await Promise.all(ranked.map(({ doc, hits }) => pageResult(doc, hits, results.matched)));
		return results;
	}

	/** Replaces "la*" with the words in the titles of the results that begin with "la". */
	async function addLongerWords(matched: Set<string>, docs: number[]): Promise<void> {
		const starts = [...matched].filter((word) => word.endsWith(REST));
		if (starts.length === 0) {
			return;
		}
		const titles = await Promise.all(docs.map(async (doc) => (await file<PageFile>(`p/${doc}.json`))[1]));
		for (const start of starts) {
			matched.delete(start);
			for (const { term } of titles.flatMap((title) => words(title))) {
				if (term.startsWith(start.slice(0, -1))) {
					matched.add(term);
				}
			}
		}
	}

	async function pageResult(doc: number, scored: Scored[], matched: Set<string>): Promise<PageResult> {
		const [url, title, trail, sections] = await file<PageFile>(`p/${doc}.json`);
		const enough = (scored[0]?.score ?? 0) * 0.4;
		const hits = scored
			.filter((hit) => hit.score >= enough)
			.slice(0, HITS)
			.map(({ section }): Hit => {
				const [anchor = "", heading = "", own = "", source = ""] = sections[section] ?? [];
				const text = own || (section === 0 && !source && sections.find((other) => other[2])?.[2]) || "";
				const inText = excerpt(text, matched);
				const inCode = inText.marks === 0 && source ? excerpt(source, matched) : undefined;
				const code = (inCode?.marks ?? 0) > 0;
				return { section, url: anchor ? `${url}#${anchor}` : url, heading, excerpt: (code && inCode ? inCode : inText).pieces, code };
			});
		return { url, title, trail, hits };
	}

	async function suggest(units: Unit[]): Promise<string[]> {
		const known = await vocabulary();
		return [...new Set(units.flatMap(({ terms: [term = ""] }) => (term.length > 2 ? closest(term, known, term.length > 5 ? 3 : 2, true) : [])))].slice(0, 4);
	}

	return { index, refresh, search };
}

export type Engine = ReturnType<typeof createEngine>;

/** The words that a question is about. */
function telling(units: Unit[]): Unit[] {
	const found = units.filter((unit) => !isFiller(unit.terms[0] ?? ""));
	return found.length > 0 ? found : units;
}

/** Words of the query. A name such as `dimLamp` is one unit: its parts are tried only when the whole is unknown. */
function toUnits(input: string): Unit[] {
	const units: (Unit & Word)[] = [];
	const found = words(input);
	found.forEach((word, i) => {
		const before = units.at(-1);
		if (before && before.start === word.start) {
			before.terms.push(word.term);
			return;
		}
		const tail = before && i === found.length - 1 && word.start < before.end;
		if (!tail) {
			units.push({ ...word, terms: [word.term], typed: input.slice(word.start, word.end), last: false });
		}
	});
	const last = units.at(-1);
	if (last) {
		last.last = last.end === input.length;
	}
	return units;
}

function toAreas(all: Manifest["areas"], found: number[]): Area[] {
	const counts = new Map<number, number>();
	for (const area of found) {
		counts.set(area, (counts.get(area) ?? 0) + 1);
	}
	return all.flatMap(([id, title], i) => (counts.has(i) ? { id, title, count: counts.get(i) ?? 0 } : []));
}

function areaFinder(runs: Manifest["runs"]): (doc: number) => number {
	const areas = runs.flatMap(([area, pages]) => new Array<number>(pages).fill(area));
	return (doc) => areas[doc] ?? -1;
}

/** Words of the title count for half in each section that lacks them: "install linux" is the section Linux of Installing. */
function inheritTitle(sections: Map<number, Scored>): void {
	const title = sections.get(0)?.title;
	if (!title) {
		return;
	}
	for (const hit of sections.values()) {
		for (const [unit, score] of title) {
			if (!hit.units.has(unit)) {
				hit.units.add(unit);
				hit.score += score / 2;
			}
		}
	}
}

function similarity(typed: string, roots: string[], word: string): number {
	if (word === typed) {
		return 1;
	}
	if (word[0] !== typed[0]) {
		return 0;
	}
	if (Math.abs(word.length - typed.length) <= 4 && word[1] === typed[1] && stems(word).some((stem) => roots.includes(stem))) {
		return SAME_STEM;
	}
	const prefix = (typed.length > 1 || typed > "\u0e00") && word.startsWith(typed);
	return prefix ? 0.35 + (0.4 * typed.length) / word.length : 0;
}

/** The best weight per page and section, over all words that match. */
function unitWeights(found: Map<string, [number, number[]]>): Map<number, Map<number, number>> {
	const docs = new Map<number, Map<number, number>>();
	for (const [quality, postings] of found.values()) {
		let doc = 0;
		for (let i = 0; i < postings.length; i += 3) {
			doc += postings[i] as number;
			raise(docs, doc, postings[i + 1] as number, (postings[i + 2] as number) * quality);
		}
	}
	return docs;
}

function raise(docs: Map<number, Map<number, number>>, doc: number, section: number, weight: number): void {
	const sections = docs.get(doc) ?? new Map<number, number>();
	docs.set(doc, sections);
	sections.set(section, Math.max(sections.get(section) ?? 0, weight));
}

function synonymMap(groups: string[][]): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const group of groups) {
		const terms = group.map((word) => words(word)[0]?.term ?? "").filter(Boolean);
		for (const term of terms) {
			map.set(term, [...(map.get(term) ?? []), ...terms.filter((other) => other !== term)]);
		}
	}
	return map;
}

function closest(typed: string, known: string[], limit: number, unfinished: boolean): string[] {
	const found: [word: string, cost: number][] = [];
	for (const word of known) {
		const whole = distance(typed, word, limit);
		const start = unfinished && whole > limit && typed.length >= 5 ? distance(typed, word, limit, true) + 0.5 : limit + 1;
		const cost = Math.min(whole, start);
		if (cost <= limit) {
			found.push([word, cost + (word[0] === typed[0] ? 0 : 0.6) + (word.length < typed.length ? 0.1 : 0) + Math.abs(word.length - typed.length) / 50]);
		}
	}
	return found.sort((a, b) => a[1] - b[1]).slice(0, 4).map(([word]) => word);
}

/** The part of a text with the most different matches, cut at spaces. */
export function excerpt(text: string, matched: Set<string>): { pieces: Piece[]; marks: number } {
	const marks = words(text).filter((word) => matched.has(word.term));
	let from = 0;
	let most = 0;
	marks.forEach((mark, i) => {
		const near = new Set<string>();
		for (let j = i; j < marks.length && (marks[j] as Word).end <= mark.start + EXCERPT - 40; j++) {
			near.add((marks[j] as Word).term);
		}
		if (near.size > most) {
			most = near.size;
			from = mark.start;
		}
	});
	let start = from < 60 ? 0 : from - 40;
	if (start > 0) {
		const space = text.indexOf(" ", start);
		start = space >= 0 && space < from ? space + 1 : from;
	}
	let end = Math.min(text.length, start + EXCERPT);
	if (end < text.length) {
		const space = text.lastIndexOf(" ", end);
		end = space > from + 20 ? space : end;
	}
	const pieces = mark(text.slice(start, end), matched);
	if (start > 0) {
		pieces.unshift(["…", false]);
	}
	if (end < text.length) {
		pieces.push(["…", false]);
	}
	return { pieces, marks: marks.length };
}

/** Splits a text into pieces that match and pieces that do not. */
export function mark(text: string, matched: Set<string>): Piece[] {
	const pieces: Piece[] = [];
	let at = 0;
	for (const { term, start, end } of words(text)) {
		if (!matched.has(term) || end <= at) {
			continue;
		}
		const from = Math.max(at, start);
		if (from > at) {
			pieces.push([text.slice(at, from), false]);
		}
		pieces.push([text.slice(from, end), true]);
		at = end;
	}
	if (at < text.length) {
		pieces.push([text.slice(at), false]);
	}
	return pieces;
}
