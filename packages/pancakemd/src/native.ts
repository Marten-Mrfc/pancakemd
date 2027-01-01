import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import type { Project } from "./content";
import { CODE, PACKAGE } from "./package-dir";
import type { ApiConfig, Diagnostic, SearchOptions } from "./types";

export interface NativeEngine {
	load(): string;
	/** The same on another thread, so that this one can go on. */
	loadAside(): Promise<string>;
	/** How many files can become a page, before `load`. */
	pageFiles(): number;
	/** Takes in all these changed, added and removed files at once. */
	update(sources: string[]): string;
	updateVariables(): string;
	/** Another name for the project, which is the title of a home page without one. */
	rename(name: string): void;
	/** Files outside of the content folder that pages take code from, as paths from that folder. */
	outsideFiles(): string[];
	/** Files that a page takes code, texts or types from, as paths from the content folder. */
	usedFiles(source: string): string[];
	/** The file that a link on a page leads to. With `byName` the link is one between double brackets. */
	linked(written: string, source: string, byName: boolean): string | null;
	/** The text of a page in PancakeMD's own Markdown, whatever tool it was written for. */
	pageText(source: string): string | null;
	diagnostics(): string;
	/** The sidebars and the sections in the header, before `nav` in the config. */
	navigation(): string;
	page(route: string): string | null;
	/** Address of the page that a file is published as. */
	routeOf(source: string): string | null;
	pages(): string[];
	/** Every page with a date as JSON, the newest first. Pages with a list have places in it. */
	posts(): string;
	/** Whether a page needs TypeScript, which takes a while to start. */
	showsTypes(): boolean;
	routes(): string[];
	/** Addresses of a translation that show the original text. */
	untranslated(): string[];
	/** Files of the original that pages of this translation use. */
	originalAssets(): string[];
	assets(): string[];
	unusedAssets(): string[];
	redirects(): string;
	images(): string;
	export(optionsJson: string): string;
	/** The files of the export that are made together with this one, made on another thread. */
	exportWith(name: string, optionsJson: string): Promise<ExportedFiles>;
	/** Works on other threads. */
}

export interface ExportedFiles {
	get(name: string): string | null;
	/** Gives the memory back. */
	close(): void;
}

/**
 * Pages of the last build that this one can leave where they are. `folder` is the place of an edition in the output,
 * such as "nl/", and pages go by their place in `pages` of its engine.
 */
export interface PageCache {
	/** Empties the output folder, apart from pages that may stay. Gives how many those are. */
	sweep(): Promise<number>;
	/** The pages to make again. The seed is about everything that a page depends on besides its content. */
	changed(engine: NativeEngine, folder: string, seed: string): Promise<number[]>;
	/** Pages as JSON. The texts of code blocks stay with the page writer of this number. */
	pages(engine: NativeEngine, folder: string, places: number[], writer: number): string[];
	/** The warnings of the pages that do not have to be made again, as JSON for each page that has any. */
	warnings(folder: string): string[];
	/** Lets a page stay next time, with its picture for shared links and its warnings as JSON. */
	keep(folder: string, place: number, card?: string, warnings?: string): void;
	/** A file that all pages of the folder share. */
	keepList(folder: string, path: string): void;
	/** Whether this file of the last build can stay. If not, its place is free. The key is about all that its content depends on. */
	claim(path: string, key: string): boolean;
	/** Writes the search index, Markdown copies, feeds and the sitemap. Gives how many files those are. */
	writeExport(engine: NativeEngine, folder: string, optionsJson: string): Promise<number>;
	/** Removes pages that the site has no more. Call it when everything is written. */
	finish(): Promise<void>;
}

/** Adds styles, scripts and the sidebar to the pages of a build, and writes them. */
export interface PageWriter {
	/** Other threads of this process open the same writer with it. */
	readonly id: number;
	/** Writes a page on another thread. `later` is HTML that scripts add to the page, and `held` is from the JSON of the page. */
	write(path: string, html: string, sidebar: Uint8Array[], later?: string, held?: number): void;
	/** The finished page itself. */
	text(html: string, sidebar: Uint8Array[], later?: string, held?: number): string;
	/** Puts those texts back in HTML of a page that is not finished yet, and those of `share`. */
	fill(html: string, held?: number): string;
	/** Keeps a text that is the same on every page, and gives a short mark that stands for it. */
	share(html: string): string;
	/** Waits until every page is on the disk, and fails when one could not be written. */
	finish(): Promise<void>;
}

interface NativeModule {
	Engine: new (optionsJson: string) => NativeEngine;
	PageWriter: { new (out: string, partsJson: string): PageWriter; open(id: number): PageWriter };
	codeTheme(name: string, json?: string): string;
	colouredCode(code: string, lang: string): string;
	PageCache: new (out: string, file?: string) => PageCache;
	drawCard(svg: string, fonts: string[]): Buffer<ArrayBuffer> | null;
	drawIcon(svg: string, size: number, padding: number, isWhite: boolean, fonts?: string[]): Buffer<ArrayBuffer> | null;
	drawAnyCard(svg: string, fonts: string[]): Buffer<ArrayBuffer> | null;
	iconFromPicture(file: string, size: number, padding: number, isWhite: boolean): Buffer<ArrayBuffer> | null;
	writeCards(cardsJson: string, fonts: string[]): Promise<number[]>;
	convertPictures(picturesJson: string): Promise<boolean[]>;
	exportPart(name: string): string | null;
	warmUp(): void;
}

export interface EngineOptions {
	contentDir: string;
	base: string;
	variables?: string;
	highlight?: boolean;
	/** Pages that explain a name, shown as links wherever code has that name. */
	codeLinks?: Record<string, string>;
	api?: ApiConfig & { words?: Record<string, string> };
	git?: boolean;
	/** The folder to keep dates and authors in, so that the next time only new commits are read. */
	gitCache?: string;
	/** Where to read dates when the content folder is not in the repository itself. */
	history?: { dir: string; path: string; commit: string };
	/** The original of a translation: used for every page and file that the content folder does not have. */
	fallback?: { dir: string; base: string; language: string };
	/** Paths in the content folder that are not part of this site. */
	exclude?: string[];
	/** First folders of addresses that another edition publishes, so links to them are not checked. */
	elsewhere?: string[];
	/** Commands for formulas. Formulas are off without it. */
	math?: Record<string, string>;
	/** Language whose quotation marks running text gets. Without it, quotes stay straight. */
	typography?: string;
	/** Marks the first use of each glossary term on a page. Default true. */
	autoTerms?: boolean;
	images?: boolean;
	/** Keep pages with `draft: true`. */
	drafts?: boolean;
	/** Frontmatter fields of the site itself; other unknown fields are then reported. */
	fields?: string[];
	/** Only take media files besides pages, for when the content folder is the whole project. */
	mediaOnly?: boolean;
	/** The repository around the content folder. */
	project?: Project;
}

export interface ExportOptions {
	title: string;
	description?: string;
	site?: string;
	search?: SearchOptions;
	markdown: boolean;
	/** Default true. It also needs `site`. */
	sitemap?: boolean;
	/** Addresses of the pages in the order of the sidebars, for the Markdown files. */
	order?: string[];
	/** Put at the top of the Markdown files, such as that they are about an old version. */
	note?: string;
	/** Name and base path of the other versions and languages, for `llms.txt`. */
	others?: [label: string, base: string][];
}

export interface LoadStats {
	pages: number;
	assets: number;
	drafts: number;
	errors: number;
	millis: number;
}

export interface UpdateResult {
	routes: string[];
	navChanged: boolean;
	/** The posts that pages share, which are part of the edition. */
	postsChanged: boolean;
	/** Problems on any page that were not there before the change. */
	diagnostics: Diagnostic[];
	millis: number;
}

export interface ImageInfo {
	source: string;
	width: number;
	height: number;
	widths: number[];
	/** Changes with the content of the file. */
	hash: string;
	/** The file belongs to the original of a translation, which publishes it. */
	original: boolean;
}

const require = createRequire(join(CODE, "index.ts"));
let cached: NativeModule | undefined;

export function createEngine(options: EngineOptions): NativeEngine {
	cached ??= loadNative();
	return new cached.Engine(JSON.stringify(options));
}

/** Files with the same answer are made together. Without an answer the export has no such file. */
export function exportPart(name: string): string | undefined {
	cached ??= loadNative();
	return cached.exportPart(name) ?? undefined;
}

/** What goes in every page, or in the ones that need it. */
export interface PageParts {
	files: { triggers: string[]; tag?: string; preloads?: string[]; style?: string }[];
	/** Styles of every page as an element. Without it pages link to stylesheets. */
	styles?: string;
	/** The link in the page that the styles take the place of. */
	link: string;
	/** Stands in the page where the sidebar goes. */
	sidebar: string;
}

export function createPageWriter(out: string, parts: PageParts): PageWriter {
	cached ??= loadNative();
	return new cached.PageWriter(out, JSON.stringify(parts));
}

export function openPageWriter(id: number): PageWriter {
	cached ??= loadNative();
	return cached.PageWriter.open(id);
}

export interface CodePalette {
	dark: boolean;
	/** Values by the name of the token, without `--pc-code-`. */
	colors: Record<string, string>;
}

/** Reads a built-in code theme by name, or a VS Code theme from its JSON. */
export function codeTheme(name: string, json?: string): CodePalette {
	cached ??= loadNative();
	return JSON.parse(cached.codeTheme(name, json)) as CodePalette;
}

/** HTML of code with the classes for its colours. */
export function colouredCode(code: string, lang: string): string {
	cached ??= loadNative();
	return cached.colouredCode(code, lang);
}

/** Loads what the engine needs for code on another thread. A command calls this before it loads its own code. */
export function warmUp(): void {
	cached ??= loadNative();
	cached.warmUp();
}

/** A picture for a shared link as PNG. Undefined when it has more in it than boxes and text in the given fonts. */
export function drawCard(svg: string, fonts: string[]): Uint8Array<ArrayBuffer> | undefined {
	cached ??= loadNative();
	return cached.drawCard(svg, fonts) ?? undefined;
}

/** The same with anything in it. It uses the fonts of this computer too, and leaves out letters that none of them has. */
export function drawAnyCard(svg: string, fonts: string[]): Uint8Array<ArrayBuffer> | undefined {
	cached ??= loadNative();
	return cached.drawAnyCard(svg, fonts) ?? undefined;
}

export interface CardFile {
	svg: string;
	/** Where the picture stays for the next build. */
	cached: string;
	target: string;
}

/** Writes pictures for shared links on other threads. Returns the ones that `drawCard` cannot draw. */
export async function writeCardFiles(cards: CardFile[], fonts: string[]): Promise<CardFile[]> {
	cached ??= loadNative();
	const left = new Set(await cached.writeCards(JSON.stringify(cards), fonts));
	return cards.filter((_, i) => left.has(i));
}

/** An SVG as a square PNG, or nothing for a drawing with text, styles or pictures in it. With fonts it draws what it can. */
export function drawIcon(svg: string, size: number, padding: number, isWhite: boolean, fonts?: string[]): Uint8Array<ArrayBuffer> | undefined {
	cached ??= loadNative();
	return cached.drawIcon(svg, size, padding, isWhite, fonts) ?? undefined;
}

/** The same from a PNG, JPEG or WebP file. */
export function iconFromPicture(file: string, size: number, padding: number, isWhite: boolean): Uint8Array<ArrayBuffer> | undefined {
	cached ??= loadNative();
	return cached.iconFromPicture(file, size, padding, isWhite) ?? undefined;
}

export interface Picture {
	file: string;
	quality: number;
	/** Width and file of each WebP version. */
	versions: [number, string][];
}

/** Makes smaller versions of pictures, and tells for each picture whether that worked. It leaves pictures in grey or print colours with a profile. */
export function convertPictures(pictures: Picture[]): Promise<boolean[]> {
	cached ??= loadNative();
	return cached.convertPictures(JSON.stringify(pictures));
}

/** Without a file for the list of pages, every build starts with an empty folder. */
export function createPageCache(out: string, file?: string): PageCache {
	cached ??= loadNative();
	return new cached.PageCache(out, file);
}

export function nativePackage(platform = process.platform, arch = process.arch): string {
	if (platform === "linux") {
		return `@pancakemd/linux-${arch}-${isMusl() ? "musl" : "gnu"}`;
	}
	if (platform === "win32") {
		return `@pancakemd/win32-${arch}-msvc`;
	}
	return `@pancakemd/${platform}-${arch}`;
}

/** The engine inside this package: built here, or one of those in a release on GitHub, which has them for every system. */
export function localEngine(): string | undefined {
	const folder = join(PACKAGE, "native");
	const files = ["pancakemd.node", `${nativePackage().replace("@pancakemd/", "")}.node`];
	return files.map((file) => join(folder, file)).find(existsSync);
}

function loadNative(): NativeModule {
	const local = localEngine();
	if (local) {
		return require(local) as NativeModule;
	}
	const name = nativePackage();
	try {
		return require(name) as NativeModule;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new Error(
			`pancakemd: no engine binary for ${process.platform}-${process.arch}. Expected the optional package ${name} to be installed (${reason}). Reinstall dependencies, or build from source with "bun run build:native".`,
		);
	}
}

function isMusl(): boolean {
	try {
		return readdirSync("/lib").some((file) => file.startsWith("ld-musl-"));
	} catch {
		return false;
	}
}
