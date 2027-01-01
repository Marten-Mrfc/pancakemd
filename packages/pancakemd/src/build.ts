import { existsSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type Published, cardStyle } from "./assets";
import { buildClientFiles, importsOf } from "./client-bundle";
import { type ResolvedConfig, loadConfig } from "./config";
import { contentNote } from "./content";
import { ProblemError, diagnosticPath, diagnosticText, inOrder } from "./diagnostics";
import {
	type LoadedEdition,
	editionEngine,
	editionProblems,
	exportEditions,
	finishSite,
	linkEditions,
	loadEditionAside,
	openEditions,
	placed,
	renderEdition,
	withWriter,
} from "./editions";
import { gitCache } from "./engine";
import { buildImages } from "./images";
import { fileLink, linkedFolder } from "./file-link";
import { type Row, bar, color, duration, heading, info, pathText, plural, report as printProblems, rows, success, tally, wrap } from "./log";
import { showStatus } from "./status";
import { notify } from "./terminal";
import { type ImageInfo, type NativeEngine, createPageCache, createPageWriter } from "./native";
import { navProblems } from "./nav-config";
import { OutFolder, checkOutFolder, clearOutFolder } from "./out-folder";
import { type BuiltFiles, type PageFile, pageFiles, pageParts } from "./page-files";
import { RenderPool } from "./pool";
import { checkPackages } from "./machine-code";
import { type Profile, mergeProfiles } from "./profile";
import { renderInputs } from "./render-inputs";
import { type CopiedAssets, copyAssets } from "./publish/assets";
import { writeCloudflare } from "./publish/cloudflare";
import { writeVercelOutput } from "./publish/hosts";
import { hashedName, pageFileFolder } from "./publish/names";
import { writeOffline } from "./publish/offline";
import { refusesCrawlers } from "./publish/robots";
import { PRINT_ROUTE, fillPrintPage, printShell } from "./publish/print";
import { rootFiles } from "./publish/root-files";
import { CardWriter } from "./publish/social";
import { siteIcons } from "./publish/icons";
import { sidebarMark } from "./renderer";
import { themeColor } from "./publish/theme-color";
import { redirectPage } from "./publish/redirects";
import { homeRedirect, notFoundPage } from "./special";
import { buildStyleFiles } from "./styles";
import type { Diagnostic } from "./types";

/** Below this a second worker costs more to start than it saves. */
const PAGES_PER_WORKER = 75;

/** The styles make a page about 55 kB larger on the disk of the host. Above this many pages that adds up. */
const PAGES_WITH_STYLES = 2000;

export interface BuildOptions {
	workers?: number;
	out?: string;
	/** Public address, in place of `site` in the config. */
	site?: string;
	base?: string;
	quiet?: boolean;
	timings?: boolean;
	/** Measure each component and page. */
	profile?: boolean;
	/** Make every page again, also those that are still the same as after the last build. */
	clean?: boolean;
	/** Build the content as it was in this commit, with the theme and the config of today. Only the pages. */
	at?: string;
	/** Changes the finished pages, before they are copied to what a host wants. */
	adjust?: (config: ResolvedConfig) => void | Promise<void>;
}

export interface BuildReport {
	pages: number;
	/** Pages that were still right from the last build. */
	unchanged: number;
	out: string;
	base: string;
	workers: number;
	files: number;
	images: number;
	/** Files in the content folder that nothing uses, so they were not published. */
	unused: string[];
	sitemap: boolean;
	totalMillis: number;
	phases: Record<string, number>;
	/** The problems as text, such as "docs/setup.md:12: unknown component". */
	warnings: string[];
	diagnostics: Diagnostic[];
	profile?: Profile;
}

/** After this many milliseconds somebody may be doing something else. */
const LONG = 10_000;

/** What a build says while it runs, the first of these that is busy. */
const ACTIVITIES: [phase: string, text: string][] = [
	["render", "Making the pages"],
	["images", "Making smaller pictures"],
	["parse (rust)", "Reading the content"],
];

export async function build(root: string, options: BuildOptions = {}): Promise<BuildReport> {
	const busy = new Set<string>();
	const hideStatus = options.quiet ? undefined : showStatus(() => ACTIVITIES.find(([phase]) => busy.has(phase))?.[1] ?? "Finishing");
	try {
		return await produce(root, options, busy, () => hideStatus?.());
	} finally {
		hideStatus?.();
	}
}

/** `busy` gets the phases that are running, and `done` is called before the results are printed. */
async function produce(root: string, options: BuildOptions, busy: Set<string>, done: () => void): Promise<BuildReport> {
	const started = performance.now();
	const phases: Record<string, number> = {};
	const time = async <T>(label: string, work: () => T | Promise<T>): Promise<T> => {
		const t = performance.now();
		busy.add(label);
		const result = await work();
		busy.delete(label);
		phases[label] = performance.now() - t;
		return result;
	};

	const config = await time("config", () => loadConfig(root, { site: options.site, base: options.base }));
	if (options.out) {
		config.out = resolve(options.out);
	}
	if (options.at) {
		onlyPagesOf(config, options.at);
	}
	checkOutFolder(config);
	if (options.clean) {
		rmSync(gitCache(config.root), { recursive: true, force: true });
	}
	const editions = await time("versions", () => openEditions(config, false, config.problems));
	const engines = editions.map((edition) => editionEngine(edition, { images: config.images, drafts: false }));
	const origin = contentNote(config.root, { dir: config.content, isProject: config.contentIsProject, readme: config.project.front });
	const notes = origin ? [origin] : [];
	if (config.base !== "/" && refusesCrawlers(config.aiCrawlers)) {
		notes.push(`Crawlers only read the robots.txt at the root of a domain, and this site is in ${config.base}. Copy the rules of robots.txt to the one at the root`);
	}
	for (const { code, label, missing } of config.languages) {
		if (missing.length > 0) {
			notes.push(`${label} shows ${plural(missing.length, "text")} of the interface in English. Translate them with text: { ${JSON.stringify(code)}: { ${JSON.stringify(missing[0])}: "…" } }`);
		}
	}
	const expected = engines.reduce((sum, engine) => sum + engine.pageFiles(), 0);
	config.inlineStyles ??= expected <= PAGES_WITH_STYLES;
	const inputs = renderInputs(config);
	checkPackages(inputs.usesPackages, expected);
	const cache = createPageCache(config.out, options.clean || options.profile || options.at ? undefined : inputs.file);
	// Most builds after the first have few pages to make.
	const size = options.workers ?? (inputs.file && existsSync(inputs.file) ? 1 : workerCount(expected));
	// The styles and scripts keep this thread busy, so what other threads do starts before them.
	const parsing = time("parse (rust)", () => Promise.all(editions.map((edition, i) => loadEditionAside(edition, engines[i] as NativeEngine))));
	const starting = time("workers", () => RenderPool.create(size, config, [], { versions: [], list: [] }, options.profile));
	const cleaning = time("clean", () => clearOutFolder(config.out, cache));
	const bundling = time("styles + scripts", () => bundle(config));
	const work: Promise<unknown>[] = [];
	// A job can fail while the build still waits for another one. The error shows once the build gets to it.
	const track = <T>(job: Promise<T>): Promise<T> => {
		job.catch(() => {});
		work.push(job);
		return job;
	};
	for (const job of [parsing, starting, cleaning, bundling]) {
		track<unknown>(job);
	}

	let profile: Profile | undefined;
	const makeAll = async () => {
		const loaded = await parsing;
		if (loaded.some(({ engine }) => engine.showsTypes())) {
			track(import("./code-types").then(({ startTypes }) => startTypes(config.root)));
		}
		const list = usedImages(loaded);
		const root = rootFiles(config, loaded);
		const [pool, bundled] = await Promise.all([starting, bundling, cleaning]);
		const links = linkEditions(config, loaded);
		const sidebar = sidebarMark();
		const plans = await Promise.all(
			loaded.map(async (edition) => {
				finishSite(edition, bundled.published, false);
				const { config: own, engine, path } = edition;
				const folder = path && `${path}/`;
				const parts = pageParts(bundled.pageFiles, edition.site, bundled.forPages, sidebar);
				const json = renderEdition(edition);
				const seed = JSON.stringify([inputs.text, json, links, { ...parts, sidebar: "" }]);
				return { edition, folder, json, places: await cache.changed(engine, folder, seed), writer: createPageWriter(own.out, parts) };
			}),
		);
		const changed = plans.reduce((sum, { places }) => sum + places.length, 0);
		pool.grow(options.workers ?? workerCount(changed), config, links, options.profile);
		pool.setLinks(links);
		const problems = new Map<LoadedEdition, Diagnostic[]>();
		const render = async ({ edition, folder, json, places, writer }: (typeof plans)[number]) => {
			const { engine, index, config: own } = edition;
			pool.setEdition(index, withWriter(json, { id: writer.id, sidebar }));
			const cards = new CardWriter(own);
			const making = pool.renderAll(index, {
				count: places.length,
				take: (from, to) => cache.pages(engine, folder, places.slice(from, to), writer.id),
				onCards: (made) => cards.add(made),
				onSettled: (place, card, warnings) =>
					cache.keep(folder, places[place] as number, card && folder + card, warnings.length > 0 ? JSON.stringify(warnings) : undefined),
			});
			const missing = pool.render(index, [notFoundPage(edition)]);
			missing.catch(() => {});
			const result = await making;
			const notFound = await missing;
			await writer.finish();
			for (const list of [...result.lists.keys(), ...notFound.lists.keys()]) {
				cache.keepList(folder, list);
			}
			await Bun.write(join(own.out, "404.html"), notFound.html[0] ?? "");
			const home = homeRedirect(edition);
			if (home) {
				await Bun.write(join(own.out, "index.html"), redirectPage({ to: home, language: edition.language }, config.site));
				notes.push(...(edition.path ? [] : [`There is no index.md, so the home address leads to ${home}`]));
			}
			cards.add(notFound.cards);
			const drawn = await cards.finish();
			if (drawn.millis !== undefined) {
				phases["social images"] = drawn.millis;
			}
			const known = cache.warnings(folder).flatMap((list): Diagnostic[] => JSON.parse(list));
			problems.set(edition, [...inOrder([...known, ...result.problems]), ...notFound.problems, ...drawn.problems]);
			if (own.printPage) {
				await time("print page", () => writePrintPage(edition, pool));
			}
		};
		const folder = new OutFolder(config.out, cache);
		const rendering = track(time("render", () => Promise.all(plans.map(render))));
		// The first pages go to the workers before the files keep this thread busy.
		await new Promise((resolve) => setImmediate(resolve));
		const exporting = track(time("export", () => exportEditions(loaded, cache)));
		const assets = track(time("assets", () => writeAssets(config, loaded, folder, new Map([...root.files, ...bundled.files]))));
		const images = track(time("images", () => Promise.all(loaded.map(({ config: own, index }) => writeImages(own, list[index] ?? [], folder)))));
		const files = await exporting;
		const [, resized, copied] = await Promise.all([rendering, images, assets]);
		if (options.profile) {
			profile = mergeProfiles((await pool.render(0, [])).profiles);
		}
		const rendered = [...pool.problems, ...loaded.filter(({ checkout }) => !checkout).flatMap((edition) => problems.get(edition) ?? [])];
		const issues: Diagnostic[] = [...config.problems, ...root.problems, ...pool.problems, ...resized.flat(), ...copied.problems];
		for (const edition of loaded) {
			const found = [...JSON.parse(edition.engine.diagnostics()), ...navProblems(edition), ...(problems.get(edition) ?? [])];
			const own = editionProblems(edition, found);
			issues.push(...own.problems);
			notes.push(...own.notes);
		}
		if (rendered.some((problem) => problem.level === "error")) {
			throw new ProblemError(issues.map((issue) => ({ ...issue, file: issue.file && diagnosticPath(issue.file, config.content) })));
		}
		await cache.finish();
		await options.adjust?.(config);
		if (config.offline) {
			await time("offline", () => writeOffline(config.out, config.base));
		}
		if (process.env.VERCEL && !options.at) {
			await time("vercel", () => writeVercelOutput(config.root, config.out, root.host));
		}
		if (config.cloudflare) {
			notes.push(...(await time("cloudflare", () => writeCloudflare(config, root.files.get("_redirects") ?? ""))));
		}
		const count = loaded.reduce((sum, { stats }) => sum + stats.pages, 0);
		return { pages: count, unchanged: count - changed, workers: pool.size, files, images: list.flat().length, issues, unused: copied.unused };
	};
	const { files, images, issues, unused, ...counts } = await makeAll().finally(async () => {
		await Promise.allSettled(work);
		await starting.then(
			(pool) => pool.terminate(),
			() => {},
		);
	});

	const report: BuildReport = {
		...counts,
		out: config.out,
		base: config.base,
		files,
		images,
		unused,
		totalMillis: performance.now() - started,
		phases,
		warnings: issues.map(diagnosticText),
		diagnostics: issues,
		profile,
		sitemap: Boolean(config.site) || !config.searchEngines,
	};
	if (!options.quiet) {
		done();
		if (report.totalMillis > LONG) {
			notify("PancakeMD", `Built ${plural(report.pages, "page")} in ${duration(report.totalMillis)}`);
		}
		printReport(report, options.timings ?? false, config, notes);
	}
	return report;
}

function onlyPagesOf(config: ResolvedConfig, commit: string): void {
	const other = { cloudflare: undefined, llms: false, printPage: false, offline: false, indexNow: false, socialImages: false as const };
	Object.assign(config, other, { versions: [{ label: commit, path: "", status: "current", ref: commit }], keepsCheckouts: true });
}

interface Bundle {
	published: Published;
	/** Scripts and styles that only some pages get. */
	pageFiles: PageFile[];
	forPages: BuiltFiles;
	files: Map<string, string | Uint8Array<ArrayBuffer>>;
}

/** Everything that has a hash of its content in its name, which pages need to know before they are rendered. */
async function bundle(config: ResolvedConfig): Promise<Bundle> {
	const own = pageFiles(config);
	const [{ shared: styles, own: ownStyles, files: styleFiles }, scripts] = await Promise.all([
		buildStyleFiles(config, own.filter(({ kind }) => kind === "css")),
		buildClientFiles(config, own.filter(({ kind }) => kind === "js")),
	]);
	const parts = [...scripts, ...ownStyles];
	const icons = await siteIcons(config, styles, false);
	const names = { styles: hashedName("style", ".css", styles), script: `${pageFileFolder(parts)}/client.js` };
	const shared = [...config.packageFiles].map(async ([name, file]): Promise<[string, Uint8Array<ArrayBuffer>]> => [name, await Bun.file(file).bytes()]);
	const inPages = config.inlineStyles ? [{ name: "style.css", code: styles }, ...ownStyles] : [];
	return {
		pageFiles: own,
		forPages: {
			styles: Object.fromEntries(inPages.map(({ name, code }) => [name.replace(/\.css$/, ""), code])),
			imports: importsOf(scripts),
		},
		published: { ...names, icons: icons.links, themeColor: themeColor(styles), cards: cardStyle(config, styles) },
		files: new Map([
			...icons.files,
			...styleFiles,
			...(await Promise.all(shared)),
			[names.styles, styles],
			...parts.map(({ name, code }): [string, string] => [`${dirname(names.script)}/${name}`, code]),
		]),
	};
}

async function writePrintPage(edition: LoadedEdition, pool: RenderPool): Promise<void> {
	const { config, engine, index } = edition;
	if (engine.page(PRINT_ROUTE)) {
		const message = `printPage makes ${PRINT_ROUTE}, but there already is a page with that address`;
		throw new ProblemError([{ level: "error", code: "config/print-page", message, file: config.file, near: "printPage" }]);
	}
	const shell = await pool.render(index, [printShell(edition)]);
	await Bun.write(join(config.out, PRINT_ROUTE, "index.html"), fillPrintPage(edition, shell.html[0] ?? ""));
}

/** The images each edition publishes. A translation leaves the ones of the original to the original. */
function usedImages(editions: LoadedEdition[]): ImageInfo[][] {
	const all = editions.map(({ engine }) => JSON.parse(engine.images()) as ImageInfo[]);
	return editions.map((edition, i) => {
		const own = (all[i] ?? []).filter(({ original }) => !original);
		const borrowed = editions.flatMap((other, j) => (other.original === edition ? (all[j] ?? []).filter(({ original }) => original) : []));
		return borrowed.length === 0 ? own : joined([...borrowed, ...own]);
	});
}

/** Every picture once, with the widths of all that show it. */
function joined(images: ImageInfo[]): ImageInfo[] {
	return [...Map.groupBy(images, ({ source }) => source).values()].map((same) => ({
		...(same.at(-1) as ImageInfo),
		widths: [...new Set(same.flatMap(({ widths }) => widths))],
	}));
}

async function writeAssets(config: ResolvedConfig, editions: LoadedEdition[], out: OutFolder, files: Bundle["files"]): Promise<CopiedAssets> {
	const copying = editions.map(async (edition): Promise<CopiedAssets> => {
		const borrowed = editions.filter(({ original }) => original === edition).flatMap(({ engine }) => engine.originalAssets());
		const copied = await copyAssets(edition.config, edition.engine, out, borrowed);
		const problems = edition.checkout ? [] : placed(edition, copied.problems);
		return { ...copied, problems, unused: edition.checkout ? [] : copied.unused.map((file) => edition.folder + file) };
	});
	const [reports] = await Promise.all([
		Promise.all(copying),
		...[...files].map(([path, content]) => out.write(join(config.out, path), content)),
	]);
	return {
		files: reports.reduce((sum, { files }) => sum + files, 0),
		bytes: reports.reduce((sum, { bytes }) => sum + bytes, 0),
		unused: reports.flatMap(({ unused }) => unused),
		problems: reports.flatMap(({ problems }) => problems),
	};
}

async function writeImages(config: ResolvedConfig, images: ImageInfo[], out: OutFolder): Promise<Diagnostic[]> {
	if (images.length === 0) {
		return [];
	}
	const { warnings } = await buildImages(config, images, out);
	return warnings.map((message) => ({ level: "warning", code: "image/variant", message }));
}

/** The engine and the bundler are busy while pages render, so more workers than half the cores made builds no faster. */
function workerCount(pages: number): number {
	return Math.max(1, Math.min(Math.ceil(availableParallelism() / 2), Math.ceil(pages / PAGES_PER_WORKER)));
}

function printReport(report: BuildReport, timings: boolean, config: ResolvedConfig, notes: string[]): void {
	for (const note of notes) {
		info(`${note}\n`);
	}
	printProblems(report.diagnostics, { contentDir: config.content });
	if (timings) {
		printTimings(report);
	}
	if (report.profile) {
		printProfile(report.profile, config.content);
	}
	const problems = report.diagnostics.length > 0 ? ` with ${color.yellow(tally(report.diagnostics))}` : "";
	success(`Built ${plural(report.pages, "page")} in ${color.bold(duration(report.totalMillis))}${problems}\n`);
	const results: Row[] = [
		{ name: "Output", text: color.accent(linkedFolder(report.out)) },
		{ name: "Files", text: `${report.files} generated, ${plural(report.images, "image")}` },
	];
	if (report.unchanged > 0) {
		results.push({ name: "Kept", text: `${plural(report.unchanged, "page")} that did not change` });
	}
	if (report.unused.length > 0) {
		const shown = report.unused.slice(0, 3).join(", ") + (report.unused.length > 3 ? ", …" : "");
		results.push({ name: "Left out", text: `${plural(report.unused.length, "file")} that no page uses: ${shown}` });
	}
	rows(results);
	console.log("");
	if (report.unused.length > 0) {
		tip("To publish a file that no page uses, put it in the public folder inside your content folder");
	}
	const clear = report.diagnostics.filter(({ fix }) => fix).length;
	if (clear > 0) {
		tip(`Run pancakemd check --fix to repair ${clear === report.diagnostics.length ? "what is wrong" : `${clear} of the problems`}`);
	}
	if (!report.sitemap) {
		tip('Set "site" in pancakemd.config.ts to get a sitemap and social cards');
	}
}

function tip(text: string): void {
	console.log(color.dim(`    ${wrap(text, 4)}\n`));
}

const BAR_WIDTH = 24;

function printTimings({ phases, workers }: BuildReport): void {
	heading("Timings", `parts run side by side, with ${plural(workers, "render worker")}`);
	const longest = Math.max(...Object.values(phases));
	const width = Math.max(...Object.keys(phases).map((phase) => phase.length));
	for (const [phase, millis] of Object.entries(phases)) {
		console.log(`    ${phase.padEnd(width)}  ${duration(millis).padStart(7)}  ${color.accent(bar(millis / longest, BAR_WIDTH))}`);
	}
	console.log("");
}

function printProfile({ components, pages }: Profile, contentDir: string): void {
	const parts = Object.entries(components).sort((a, b) => b[1].millis - a[1].millis).slice(0, 10);
	const width = Math.max(...parts.map(([name]) => name.length));
	const slowest = parts[0]?.[1].millis ?? 1;
	heading("Slowest components", "without the ones inside them");
	for (const [name, { count, millis }] of parts) {
		const each = `${plural(count, "time")}, ${Math.round((millis * 1000) / count)} µs each`;
		console.log(`    ${name.padEnd(width)}  ${duration(millis).padStart(7)}  ${color.accent(bar(millis / slowest, BAR_WIDTH).padEnd(BAR_WIDTH))}  ${color.dim(each)}`);
	}
	console.log("");
	heading("Slowest pages", "to render");
	for (const [source, millis] of Object.entries(pages).sort((a, b) => b[1] - a[1]).slice(0, 10)) {
		const file = join(contentDir, source);
		const path = pathText(source);
		console.log(`    ${duration(millis).padStart(7)}  ${existsSync(file) ? fileLink(path, file) : path}`);
	}
	console.log("");
}
