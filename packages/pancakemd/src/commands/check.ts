import { availableParallelism } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { diagnosticPath, located, uniqueDiagnostics } from "../diagnostics";
import { editionEngine, linkEditions, loadEdition, openEditions, placed, renderEdition } from "../editions";
import { codeLink } from "../docs-links";
import { fileLink } from "../file-link";
import { banner, bar, color, duration, heading, info, pathText, plural, report, success, tally } from "../log";
import { navProblems } from "../nav-config";
import { displayPath, slashes } from "../paths";
import { RENAMES } from "../renames";
import { atOnce, notify, showProgress } from "../terminal";
import { RenderPool } from "../pool";
import type { Diagnostic, Edit, Fragment, Heading, Page } from "../types";
import { type ExternalLink, checkExternalLinks } from "./external-links";
import { syntaxProblems } from "./code-syntax";
import { coverage } from "./coverage";
import { type Repair, repair } from "./fix";
import { copiesIn } from "./copies";
import { lostAddresses, readOldSite } from "./old-site";
import { outdatedPages, wayUp } from "./outdated";
import { writingProblems } from "./writing";
import { searchProblems } from "./search";
import { unknownStyles } from "./style-names";

export interface CheckOptions {
	/** Everything below that asks no other website and needs no address. */
	all?: boolean;
	/** Also request every link to another website. */
	external?: boolean;
	/** Also compare the dates in git: of pages with the code they show, and of translations with their originals. */
	outdated?: boolean;
	/** Address of the site as it was, or a file with its sitemap: every address there has to lead somewhere. */
	oldSite?: string;
	/** Also look at the words and sentences themselves. */
	writing?: boolean;
	/** Also look for names in the code that no page mentions. */
	coverage?: boolean;
	/** Also try what readers would type to find each page. */
	search?: boolean;
	/** Codes to leave out, such as "image" or "image/no-alt". */
	skip?: string[];
	/** Files and folders to report about, from the current folder or from the content folder. */
	only?: string[];
	/** Repair what has one clear answer, and return what is left. */
	fix?: boolean;
	/** Repair only names that PancakeMD itself changed. */
	renamesOnly?: boolean;
	/** Hears how many repairs were made. */
	repaired?: (count: number) => void;
	json?: boolean;
	quiet?: boolean;
	/** Without the name of the command above it, for `pancakemd dev`. */
	inside?: boolean;
}

/** After this many milliseconds somebody may be doing something else. */
const LONG = 10_000;

/** One repair can bring the next mistake to light. */
const ROUNDS = 5;

export async function check(root: string, options: CheckOptions = {}): Promise<Diagnostic[]> {
	const started = performance.now();
	const talk = !options.json && !options.quiet;
	if (talk && !options.inside) {
		banner("check", root);
	}
	let { problems, config, pages, notes } = await look(root, options, talk);
	const repairs: Repair[] = [];
	for (let round = 0; options.fix && round < ROUNDS; round++) {
		const made = repair(options.renamesOnly ? problems.filter(({ since }) => since) : problems, config);
		if (made.length === 0) {
			break;
		}
		repairs.push(...made);
		({ problems, config, pages, notes } = await look(root, options, talk));
	}

	if (repairs.length > 0) {
		options.repaired?.(repairs.length);
	}
	if (options.json) {
		console.log(JSON.stringify(problems.map((problem) => withPath(problem, config)), null, 2));
	} else if (talk) {
		printRepairs(repairs, options.fix === true);
		report(problems, { contentDir: config.content, limit: Number.POSITIVE_INFINITY, places: 20 });
		notes.forEach(info);
		if (performance.now() - started > LONG) {
			notify("PancakeMD", `Checked ${plural(pages, "page")}: ${problems.length === 0 ? "no problems" : tally(problems)}`);
		}
		print(problems, `Checked ${plural(pages, "page")} in ${duration(performance.now() - started)}`, options);
	}
	if (process.env.GITHUB_ACTIONS && talk) {
		for (const problem of problems) {
			console.log(annotation(withPath(problem, config)));
		}
	}
	return problems;
}

interface Findings {
	problems: Diagnostic[];
	config: ResolvedConfig;
	pages: number;
	notes: string[];
}

async function look(root: string, asked: CheckOptions, talk: boolean): Promise<Findings> {
	const loaded = await loadConfig(root);
	const options = asked.all ? { ...asked, outdated: true, writing: true, search: true, coverage: loaded.covers.length > 0 } : asked;
	const config = options.outdated ? { ...loaded, lastUpdated: true } : loaded;
	const isAsked = chosen(options.only, config);
	const use = { images: false, drafts: true };
	const editions = openEditions(config, false, config.problems)
		.filter(({ checkout }) => !checkout)
		.map((edition, index) => loadEdition(Object.assign(edition, { index }), editionEngine(edition, use)));
	const pages = editions.map(({ engine }) => engine.pages());
	const parsed = editions.map(({ folder }, i) => (pages[i] ?? []).flatMap((page) => ownPage(JSON.parse(page), folder)));
	const all = parsed.flat();
	const size = Math.min(availableParallelism(), Math.max(1, Math.ceil(pages.flat().length / 100)));
	const pool = await RenderPool.create(size, config, editions.map((edition) => renderEdition(edition)), linkEditions(config, editions));
	const rendered = await Promise.all(
		editions.map(async (edition, i) => placed(edition, (await pool.render(edition.index, pages[i] ?? [])).problems)),
	);
	pool.terminate();

	const found: Diagnostic[] = [
		...config.problems,
		...editions.flatMap((edition) => placed(edition, JSON.parse(edition.engine.diagnostics()))),
		...editions.flatMap(navProblems),
		...pool.problems,
		...rendered.flat(),
		...all.flatMap(pageProblems),
		...parsed.flatMap(sameTitles),
		...unusedVariables(config, all),
		...unknownStyles(config),
		...syntaxProblems(editions),
	];
	const reported = all.filter(({ source }) => isAsked(source));
	const notes: string[] = [];
	if (options.external) {
		const links = externalLinks(reported);
		const result = await checkExternalLinks(links, config, (done) => talk && progress(done, links.size));
		found.push(...result.problems);
		if (talk) {
			clearProgress();
		}
		notes.push(`${plural(links.size, "link")} to other websites${result.unsure > 0 ? `, ${result.unsure} could not be checked` : ""}`);
	}
	if (options.outdated) {
		const hasDates = asked.outdated || wayUp(config.content) !== undefined;
		found.push(...(hasDates ? outdatedPages(config, editions) : []), ...outdatedCopies(config));
		if (!hasDates) {
			notes.push("Pages that fell behind were not looked for, because this site is not in a git repository");
		}
	}
	if (options.oldSite) {
		const old = await readOldSite(options.oldSite);
		const lost = lostAddresses(old, config, editions);
		found.push(...lost);
		notes.push(`${plural(old.length, "page")} of the old site`);
	}
	if (options.coverage) {
		const covered = coverage(config, editions);
		found.push(...covered.problems);
		notes.push(covered.note);
	}
	if (options.writing) {
		found.push(...writingProblems(config, editions));
	}
	if (options.search) {
		const tried = await searchProblems(config, editions);
		found.push(...tried.problems);
		notes.push(tried.note);
	}
	const problems = uniqueDiagnostics(found)
		.filter(({ code }) => !options.skip?.some((skip) => code === skip || code.startsWith(`${skip}/`)))
		.filter(({ file }) => !options.only || (file !== undefined && isAsked(file)))
		.map((problem) => located(problem, config.content));
	return { problems, config, pages: reported.length, notes };
}

/** Whether a file is one of those that were asked for, or in one of those folders. */
export function chosen(only: string[] | undefined, { content }: ResolvedConfig): (file: string) => boolean {
	if (!only) {
		return () => true;
	}
	// Both, because "components" can be the folder with your own components and a folder with pages.
	const places = only.flatMap((path) => {
		const found = [resolve(path), resolve(content, path)].filter((candidate) => existsSync(candidate));
		if (found.length === 0) {
			throw new Error(`There is no file or folder ${path}, here or in the content folder`);
		}
		return found;
	});
	return (file) => {
		const path = diagnosticPath(file, content);
		return places.some((place) => path === place || path.startsWith(place + sep));
	};
}

/** The page with its path from the main content folder. A page without translation is checked in its own language. */
function ownPage(page: Page, folder: string): Page[] {
	return page.fallback ? [] : [{ ...page, source: folder + page.source }];
}

function printRepairs(repairs: Repair[], isAsked: boolean): void {
	if (!isAsked) {
		return;
	}
	if (repairs.length === 0) {
		info("Nothing here has one clear repair\n");
		return;
	}
	const files = new Set(repairs.map(({ file }) => file));
	success(`Repaired ${plural(repairs.length, "problem")} in ${plural(files.size, "file")}\n`);
	for (const [file, list] of Map.groupBy(repairs, (made) => made.file)) {
		console.log(`    ${fileLink(pathText(displayPath(file)), file, list[0]?.line)}`);
		const width = String(Math.max(...list.map(({ line }) => line))).length;
		for (const { line, edits } of list.sort((a, b) => a.line - b.line)) {
			const [{ find, replace } = { find: "", replace: "" }, ...others] = edits;
			const more = others.length > 0 ? color.dim(` and ${plural(others.length, "line")} more`) : "";
			console.log(`    ${color.dim(`${" ".repeat(width - String(line).length)}${fileLink(String(line), file, line)} │`)} ${color.red(find)} ${color.dim("→")} ${color.green(replace)}${more}`);
		}
		console.log("");
	}
}

const OVERVIEW_WIDTH = 20;

/** With more problems than this, a list of the kinds shows where to start. */
const FEW = 10;

function print(problems: Diagnostic[], done: string, { fix, inside }: CheckOptions): void {
	if (problems.length === 0) {
		success(`${done}, no problems\n`);
		return;
	}
	const kinds = [...Map.groupBy(problems, ({ code }) => code)].sort((a, b) => b[1].length - a[1].length);
	if (problems.length > FEW && kinds.length > 1) {
		heading("Overview", "from the most to the least");
		const most = kinds[0]?.[1].length ?? 1;
		const width = Math.max(...kinds.map(([code]) => code.length));
		for (const [code, { length }] of kinds) {
			console.log(`    ${codeLink(code)}${" ".repeat(width - code.length)}  ${String(length).padStart(4)}  ${color.accent(bar(length / most, OVERVIEW_WIDTH))}`);
		}
		console.log("");
	}
	const mark = problems.some(({ level }) => level === "error") ? color.red("✗") : color.yellow("▲");
	const files = new Set(problems.flatMap(({ file }) => file ?? []));
	console.log(`  ${mark} ${done}: ${color.bold(tally(problems))}${files.size > 1 ? ` in ${files.size} files` : ""}`);
	const clear = problems.filter((problem) => problem.fix).length;
	if (clear > 0 && !fix) {
		const how = inside ? `Press ${color.accent("f")}` : `Run ${color.accent("pancakemd check --fix")}`;
		console.log(`    ${how} to repair ${clear === problems.length ? (clear === 1 ? "it" : "all of them") : `${clear} of them`}`);
	}
	console.log("");
}

const PROGRESS_WIDTH = 24;

/** One line that is replaced by the next, only where somebody is watching. */
function progress(done: number, all: number): void {
	if (process.stdout.isTTY) {
		const line = color.accent(bar(done / all, PROGRESS_WIDTH).padEnd(PROGRESS_WIDTH));
		process.stdout.write(atOnce(`\r\x1b[K  ${line}  ${done} of ${all} links ${color.dim("to other websites")}`));
		showProgress(done / all);
	}
}

function clearProgress(): void {
	if (process.stdout.isTTY) {
		process.stdout.write("\r\x1b[K");
		showProgress("none");
	}
}

function withPath(problem: Diagnostic, config: ResolvedConfig): Diagnostic {
	const { near: _near, ...rest } = problem;
	return problem.file ? { ...rest, file: slashes(relative(process.cwd(), diagnosticPath(problem.file, config.content))) } : rest;
}

/** Shows the problem beside the line in a pull request. */
export function annotation({ level, code, message, hint, file, line, column }: Diagnostic): string {
	const property = (value: string) => data(value).replaceAll(":", "%3A").replaceAll(",", "%2C");
	const place = Object.entries({ file, line, col: column, title: code })
		.filter(([, value]) => value !== undefined)
		.map(([name, value]) => `${name}=${property(String(value))}`);
	return `::${level} ${place.join(",")}::${data(hint ? `${message}. ${hint}` : message)}`;
}

function data(value: string): string {
	return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function pageProblems(page: Page): Diagnostic[] {
	return page.origin ? imageProblems(page) : [...oldFields(page), ...headingProblems(page), ...imageProblems(page), ...emptyLinks(page)];
}

/** The engine lets unknown fields pass, because a site can have its own. These were ours. */
function oldFields({ frontmatter, source }: Page): Diagnostic[] {
	return RENAMES.filter(({ kind, from }) => kind === "field" && from in frontmatter).map(({ from }) => ({
		level: "warning",
		code: "frontmatter/unknown",
		message: `unknown field \`${from}\``,
		file: source,
		near: `${from}:`,
	}));
}

function headingProblems(page: Page): Diagnostic[] {
	let previous = 1;
	return page.headings.flatMap(({ depth, text }, index): Diagnostic[] => {
		const isSkip = depth > previous + 1;
		const expected = previous + 1;
		previous = depth;
		if (!isSkip) {
			return [];
		}
		const message = `heading "${text}" is level ${depth}, but level ${expected} comes next`;
		const hint = `Write ${"#".repeat(expected)} ${text}`;
		const fix = raised(page.headings.slice(index), depth - expected);
		return [{ level: "warning", code: "heading/skipped-level", message, file: page.source, near: headingText(depth, text), hint, fix }];
	});
}

const headingText = (depth: number, text: string) => `${"#".repeat(depth)} ${text}`;

/** A heading moves up together with those beside and below it, so that they stay beside and below it. */
function raised(headings: Heading[], levels: number): Edit[] {
	const first = headings[0]?.depth ?? 1;
	const end = headings.findIndex(({ depth }) => depth < first);
	return headings.slice(0, end < 0 ? undefined : end).map(({ depth, text }) => ({ find: headingText(depth, text), replace: headingText(depth - levels, text) }));
}

/** Two pages with one title look the same in the search, in the sidebar and in the tabs of a browser. */
function sameTitles(pages: Page[]): Diagnostic[] {
	const written = pages.filter(({ origin, blog }) => !origin && !blog);
	const groups = [...Map.groupBy(written, ({ title, source }) => `${dirname(source)}\n${title.trim().toLowerCase()}`).values()];
	return groups.flatMap(([first, ...others]) =>
		others.map(({ title, source }): Diagnostic => ({
			level: "warning",
			code: "page/same-title",
			message: `"${title}" is also the title of ${first?.source}`,
			file: source,
			near: title,
			hint: "Give each page a title that tells them apart",
		})),
	);
}

function emptyLinks(page: Page): Diagnostic[] {
	return fragments(page.body).flatMap(({ html }) =>
		[...html.matchAll(/<a\b([^>]*)>\s*<\/a>/g)].flatMap(([, attributes = ""]): Diagnostic[] => {
			const href = attribute(` ${attributes}`, "href");
			if (!href || /\b(aria-label|aria-hidden|title)=/.test(attributes)) {
				return [];
			}
			return [
				{
					level: "warning",
					code: "link/no-text",
					message: `the link to ${href} has no text`,
					file: page.source,
					near: "[](",
					hint: "Say where it leads between the brackets, because nobody can see or hear it now",
				},
			];
		}),
	);
}

function imageProblems(page: Page): Diagnostic[] {
	return fragments(page.body).flatMap(({ html }) =>
		[...html.matchAll(/<img\b[^>]*>/g)].flatMap(([tag]): Diagnostic[] => {
			const alt = attribute(tag, "alt");
			if (alt || /\brole="presentation"|\baria-hidden="true"/.test(tag)) {
				return [];
			}
			const file = attribute(tag, "src")?.split("/").pop() ?? "";
			return [
				{
					level: "warning",
					code: "image/no-alt",
					message: `image ${file} has no alternative text`,
					file: page.source,
					near: file,
					hint: "Say what it shows between the brackets: ![A red button](button.png)",
				},
			];
		}),
	);
}

function attribute(tag: string, name: string): string | undefined {
	return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function unusedVariables(config: ResolvedConfig, pages: Page[]): Diagnostic[] {
	if (!existsSync(config.variables)) {
		return [];
	}
	const lines = readFileSync(config.variables, "utf8").split("\n");
	const names = lines.flatMap((line, i) => {
		const name = /^["']?([\w.-]+)["']?\s*:/.exec(line)?.[1];
		return name ? [{ name, line: i + 1 }] : [];
	});
	const text = names.length > 0 ? pages.filter(({ origin, blog }) => !origin && !blog).map((page) => readFileSync(join(config.content, page.source), "utf8")).join("\n") : "";
	return names
		.filter(({ name }) => !text.includes(`:var[${name}]`))
		.map(({ name, line }) => ({
			level: "warning",
			code: "variables/unused",
			message: `variable ${name} is not used on any page`,
			file: config.variables,
			line,
		}));
}

/** Full copies of default components do not follow the defaults. */
function outdatedCopies(config: ResolvedConfig): Diagnostic[] {
	return copiesIn(config)
		.filter(({ isFresh, original }) => !isFresh && original)
		.map(({ file, version }) => ({
			level: "warning",
			code: "component/outdated-copy",
			message: `the default changed since this copy was made, with PancakeMD ${version}`,
			file,
			line: 1,
			hint: "Run pancakemd eject --update to take in what changed",
		}));
}

function externalLinks(pages: Page[]): Map<string, ExternalLink> {
	const links = new Map<string, ExternalLink>();
	for (const page of pages) {
		const parts = fragments(page.body);
		const inText = parts.flatMap(({ html }) => [...html.matchAll(/\shref="(https?:\/\/[^"]+)"/g)].map((match) => match[1] ?? ""));
		const inProps = parts.flatMap(({ slots = [] }) => slots.flatMap(({ props }) => [props.href, props.to]));
		for (const href of [...inText, ...inProps]) {
			if (typeof href !== "string" || !/^https?:\/\//.test(href)) {
				continue;
			}
			const url = href.replaceAll("&amp;", "&");
			const link = links.get(url) ?? { url, pages: [] };
			link.pages.push(page.source);
			links.set(url, link);
		}
	}
	return links;
}

/** The fragment with everything nested in its components. */
function fragments(fragment: Fragment): Fragment[] {
	const inside = (fragment.slots ?? []).flatMap(({ children, label }) => [children, label].flatMap((part) => (part ? fragments(part) : [])));
	return [fragment, ...inside];
}
