import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, join, posix } from "node:path";
import { type Published, siteInfo } from "./assets";
import type { ResolvedConfig } from "./config";
import { type Diagnostic, diagnosticPath, errorDiagnostic } from "./diagnostics";
import { engineOptions } from "./engine";
import type { ResolvedLanguage } from "./i18n/languages";
import { plural } from "./log";
import { type EngineOptions, type ExportOptions, type LoadStats, type NativeEngine, type PageCache, createEngine } from "./native";
import { siteNavigationJson } from "./nav-config";
import type { RenderEdition } from "./renderer";
import { exportOptions } from "./special";
import type { SiteInfo } from "./types";
import { type Checkout, checkoutVersion, pruneCheckouts } from "./versions/checkout";
import type { EditionSummary, Editions } from "./versions/links";
import type { ResolvedVersion } from "./versions/resolve";

/** One language of one version: a site of its own, in a folder of the output. Most sites have a single edition. */
export interface Edition {
	/** Position in the list of editions, which the render workers know it by. */
	index: number;
	/** Folder in the output, such as "", "nl" or "1.0/nl". */
	path: string;
	/** The config as if this edition were the whole site. */
	config: ResolvedConfig;
	language: ResolvedLanguage;
	/** Position in `config.versions`; 0 without versions. */
	version: number;
	status: ResolvedVersion["status"];
	/** Folder of a translation in the content folder, such as "nl/". */
	folder: string;
	/** Edition with the original text, for a translation. */
	original?: Edition;
	/** Where the content of another version is. */
	checkout?: Checkout;
	site: SiteInfo;
}

export interface LoadedEdition extends Edition {
	engine: NativeEngine;
	stats: LoadStats;
}

/** Every edition of the site. In dev a version that git does not have is left out with a warning in `problems`. */
export function openEditions(config: ResolvedConfig, dev: boolean, problems: Diagnostic[]): Edition[] {
	if (config.versions.length === 0) {
		return versionEditions(config, 0, dev).map(numbered);
	}
	const editions = config.versions.flatMap((_, version) => {
		try {
			return versionEditions(config, version, dev);
		} catch (error) {
			if (!dev) {
				throw error;
			}
			problems.push({ ...errorDiagnostic(error, "version/missing"), level: "warning", file: config.file, near: "versions", line: undefined });
			return [];
		}
	});
	if (!config.keepsCheckouts) {
		pruneCheckouts(config, editions.flatMap(({ checkout }) => checkout ?? []));
	}
	return editions.map(numbered);
}

function numbered(edition: Edition, index: number): Edition {
	return Object.assign(edition, { index });
}

/** All languages of one version, the main language first. */
function versionEditions(config: ResolvedConfig, version: number, dev: boolean): Edition[] {
	const entry = config.versions[version];
	if (entry?.href) {
		return [];
	}
	const checkout = entry?.ref ? checkoutVersion(config, entry) : undefined;
	const content = checkout?.content ?? config.content;
	const languages = config.languages.filter(({ main, code }) => main || !checkout || existsSync(join(content, code)));
	const editions: Edition[] = [];
	for (const language of languages) {
		const folder = language.main ? "" : `${language.code}/`;
		const path = [entry?.path, folder.slice(0, -1)].filter(Boolean).join("/");
		const own: ResolvedConfig = {
			...config,
			title: language.title ?? config.title,
			description: language.description ?? config.description,
			base: path ? `${config.base}${path}/` : config.base,
			out: join(config.out, path),
			content: join(content, folder),
			project: { ...config.project, place: posix.join(config.project.place, folder).replace(/^\.$|\/$/g, ""), ...(checkout || folder ? { web: undefined, front: undefined } : {}) },
			variables: checkout?.variables ?? config.variables,
			editLink: checkout ? undefined : config.editLink,
			fields: checkout ? undefined : config.fields,
			languages: [language],
		};
		editions.push({
			index: 0,
			path,
			config: own,
			language,
			version,
			status: entry?.status ?? "current",
			folder,
			original: editions[0],
			checkout,
			site: siteInfo(own, dev),
		});
	}
	return editions;
}

/** Fills in what is only known once styles, scripts and icons are made. */
export function finishSite(edition: Edition, published: Partial<Published>, dev: boolean): void {
	edition.site = siteInfo(edition.config, dev, published, edition.original?.site);
}

export function editionOptions({ config, checkout, original, folder }: Edition, use: { images: boolean; drafts: boolean }): EngineOptions {
	return engineOptions(config, {
		...use,
		history: checkout && { ...checkout.history, path: posix.join(checkout.history.path, folder).replace(/(?<=.)\/$/, "") },
		fallback: original && { dir: original.config.content, base: original.config.base, language: original.language.code },
	});
}

export function editionEngine(edition: Edition, use: { images: boolean; drafts: boolean }): NativeEngine {
	return createEngine(editionOptions(edition, use));
}

export function loadEdition(edition: Edition, engine: NativeEngine): LoadedEdition {
	return withStats(edition, engine, engine.load());
}

/** Loads on another thread. In a build this one has scripts and styles to bundle in the meantime. */
export async function loadEditionAside(edition: Edition, engine: NativeEngine): Promise<LoadedEdition> {
	return withStats(edition, engine, await engine.loadAside());
}

function withStats(edition: Edition, engine: NativeEngine, first: string): LoadedEdition {
	const { checkout, folder } = edition;
	const isComplete = !checkout?.restore(engine.outsideFiles().map((file) => posix.join(folder, file)));
	const stats = JSON.parse(isComplete ? first : engine.load()) as LoadStats;
	return Object.assign(edition, { engine, stats });
}

export function isLoaded(edition: Edition): edition is LoadedEdition {
	return "engine" in edition;
}

/** As JSON, because sending a long text to a worker is much faster than sending the navigation of a large site. */
export function renderEdition({ engine, site, folder, config }: LoadedEdition): string {
	const edition: Omit<RenderEdition, "posts" | "nav"> = { site, folder };
	return `{"posts":${engine.posts()},"nav":${siteNavigationJson(engine, config)},${JSON.stringify(edition).slice(1)}`;
}

/** Tells the workers how a build writes its pages, which is different each time. */
export function withWriter(edition: string, writer: RenderEdition["writer"]): string {
	return `{"writer":${JSON.stringify(writer)},${edition.slice(1)}`;
}

/** What every page needs to link to itself in the other editions. Empty on a site with one edition. */
export function linkEditions(config: ResolvedConfig, editions: Edition[]): Editions {
	if (editions.length < 2 && config.versions.length < 2) {
		return { versions: [], list: [] };
	}
	const list = editions.map((edition): EditionSummary => {
		const { code, label, dir } = edition.language;
		const engine = isLoaded(edition) ? edition.engine : undefined;
		return {
			base: edition.config.base,
			version: edition.version,
			language: { code, label, dir },
			routes: engine?.routes(),
			untranslated: engine?.untranslated() ?? [],
		};
	});
	return { versions: config.versions, list };
}

/** The file of a problem as seen from the main content folder, or as a full path when it is from another version. */
export function placed(edition: Edition, problems: Diagnostic[]): Diagnostic[] {
	const { checkout, config, folder } = edition;
	if (!checkout && !folder) {
		return problems;
	}
	const place = (file: string) => (checkout || isAbsolute(file) ? diagnosticPath(file, config.content) : posix.join(folder, file));
	return problems.map((problem) => (problem.file ? { ...problem, file: place(problem.file) } : problem));
}

/** Problems to report. Content of another version is fixed in git, so its warnings are only counted. */
export function editionProblems(edition: Edition, found: Diagnostic[]): { problems: Diagnostic[]; notes: string[] } {
	const { checkout, config, version } = edition;
	if (!checkout) {
		return { problems: placed(edition, found), notes: [] };
	}
	const failures = found.filter(({ level }) => level === "error").map((problem): Diagnostic => ({ ...problem, level: "warning" }));
	const rest = found.length - failures.length;
	const label = [config.versions[version]?.label, edition.folder && edition.language.label].filter(Boolean).join(", ");
	return {
		problems: placed(edition, failures),
		notes: rest > 0 ? [`Version ${label} has ${plural(rest, "warning")} about its content`] : [],
	};
}

/** Says in the Markdown files which version they are about, and where the other versions and languages are. */
function aboutEdition(edition: LoadedEdition, editions: LoadedEdition[]): Pick<ExportOptions, "note" | "others"> {
	const labelOf = ({ version, language, config }: LoadedEdition) =>
		[config.versions[version]?.label, config.languages.length > 1 || editions.some((other) => other.folder) ? language.label : undefined].filter(Boolean).join(", ");
	const { status, site, config, version } = edition;
	const notice = status === "current" ? undefined : site.text[`notice.${status}`];
	return {
		note: notice?.replace("{version}", config.versions[version]?.label ?? ""),
		others: editions.filter((other) => other !== edition).map((other) => [labelOf(other), other.config.base]),
	};
}

const SITEMAP = "sitemap.xml";
const SITEMAP_ENTRIES = /<url>[\s\S]*<\/url>\n?/;

/** Writes the search index, the Markdown copies and one sitemap with every language. Other versions are not in it. */
export async function exportEditions(editions: LoadedEdition[], cache: PageCache): Promise<number> {
	const maps: string[] = [];
	let files = 0;
	for (const edition of editions) {
		const { engine, config, status, path } = edition;
		const options = { ...exportOptions(config, engine), ...aboutEdition(edition, editions), sitemap: status === "current" && config.searchEngines };
		files += await cache.writeExport(engine, path && `${path}/`, JSON.stringify(options));
		const map = join(config.out, SITEMAP);
		if (path && existsSync(map)) {
			maps.push(SITEMAP_ENTRIES.exec(readFileSync(map, "utf8"))?.[0] ?? "");
			rmSync(map);
			files--;
		}
	}
	const main = editions.find(({ path }) => !path);
	if (main && maps.length > 0) {
		const map = join(main.config.out, SITEMAP);
		writeFileSync(map, readFileSync(map, "utf8").replace("</urlset>", `${maps.join("")}</urlset>`));
	}
	return files;
}
