import { type Dirent, existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { readBook } from "./books";
import { displayPath } from "./paths";

/** Files that become a page. A CSV file is one when Notion exported it. */
export const PAGE = /\.(?:mdx?|markdown|[qr]md|livemd|ipynb)$| [0-9a-f]{32}\.csv$/i;
const FOLDER = "content";
export const CONFIG_FILES = ["pancakemd.config.ts", "pancakemd.config.js", "pancakemd.config.json"];
/** The first is the folder of Starlight. */
const OTHER_FOLDERS = ["src/content/docs", "docs", "doc", "src/content", "website/docs", "website/content", "site/content"];
/** Settings of Hugo, whose pages are in content/ as well. */
const HUGO = ["toml", "yaml", "yml", "json"].map((end) => `hugo.${end}`);
const DOCFX = "docfx.json";
const FRONT = /^(?:(?:\(\d+\))?index|readme)\.(?:mdx?|markdown|[qr]md)$/i;
/** Folders at the top of a project that hold output or other people's files. */
const NOT_CONTENT = ["build", "coverage", "out", "target", "vendor", "node_modules"];

export interface ContentFolder {
	dir: string;
	/** Whether this is the project itself, with other files between the pages. */
	isProject: boolean;
	/** Paths in the folder that are not part of the site. */
	ignore: string[];
	/** The README next to the folder, which is the first page when the folder has none. */
	readme?: string;
	/** Whether it was found, and not made for this site. */
	isFound: boolean;
}

export class NoContentError extends Error {
	constructor(
		readonly root: string,
		/** Where the first page would go. */
		readonly dir: string,
	) {
		const where = displayPath(dir === join(root, "content") && !existsSync(dir) ? root : dir);
		super(`There is no Markdown in ${where === "." ? "this folder" : where}`);
		this.name = "NoContentError";
	}
}

/** Whether a `content` folder belongs to Hugo, or to a project that does not have PancakeMD in its package.json. */
function isOfAnotherTool(root: string): boolean {
	const manifest = join(root, "package.json");
	return HUGO.some((file) => existsSync(join(root, file))) || (existsSync(manifest) && !/pancakemd/i.test(readFileSync(manifest, "utf8")) && !CONFIG_FILES.some((file) => existsSync(join(root, file))));
}

/** Whether `components/` is for React or the like, which PancakeMD's components are not made with. */
export function hasOtherComponents(root: string): boolean {
	const manifest = join(root, "package.json");
	return isOfAnotherTool(root) && existsSync(manifest) && /"(?:react|preact|next|solid-js|@docusaurus\/core)"\s*:/.test(readFileSync(manifest, "utf8"));
}

/** The folder from the config, otherwise content/, otherwise docs/, otherwise the project itself. */
export function findContent(root: string, configured: string | undefined, ownFolders: string[]): ContentFolder {
	const named = configured === undefined ? (bookFolder(root) ?? usualFolder(root)) : resolve(root, configured);
	if (named && named !== root) {
		if (!hasMarkdown(named)) {
			throw new NoContentError(root, named);
		}
		const isUsual = configured === undefined || named === (bookFolder(root) ?? usualFolder(root));
		const isFound = isUsual && (named !== join(root, FOLDER) || isOfAnotherTool(root));
		return { dir: named, isProject: false, ignore: isFound ? partsIn(named) : [], isFound, readme: isFound && configured === undefined ? readmeBeside(root, named) : undefined };
	}
	const inside = ownFolders.map((dir) => relative(root, dir).replaceAll("\\", "/"));
	const ignore = [...new Set([...NOT_CONTENT, ...inside.filter((path) => path && !path.startsWith("..")), ...partsIn(root)])];
	if (!hasMarkdown(root, ignore)) {
		throw new NoContentError(root, join(root, FOLDER));
	}
	return { dir: root, isProject: true, ignore, isFound: true };
}

/** Whether a folder has pages and not the components of a site. */
export function holdsPages(dir: string): boolean {
	return hasMarkdown(dir) && !fileNames(dir).some((name) => name.endsWith(".tsx"));
}

/** Folders of DocFX and Mintlify with text that pages take in, which are no pages themselves. */
function partsIn(dir: string, prefix = ""): string[] {
	if (!prefix && ["docs.json", "mint.json"].some((name) => existsSync(join(dir, name)))) {
		return ["snippets"];
	}
	if (!prefix && !existsSync(join(dir, DOCFX))) {
		return [];
	}
	const folders = visibleEntries(join(dir, prefix)).filter((entry) => entry.isDirectory());
	return folders.flatMap(({ name }) => (name === "includes" ? [`${prefix}${name}`] : partsIn(dir, `${prefix}${name}/`)));
}

function docfxFolder(root: string): string | undefined {
	const folders = existsSync(join(root, DOCFX)) ? [] : visibleEntries(root).filter((entry) => entry.isDirectory());
	return folders.find(({ name }) => existsSync(join(root, name, DOCFX)))?.name;
}

/** Settings of tools whose pages are in the same folder and the ones below it. */
const AT_THE_TOP = ["_quarto.yml", "_toc.yml", "myst.yml", "mint.json", "docs.json"];

function bookFolder(root: string): string | undefined {
	if (AT_THE_TOP.some((name) => existsSync(join(root, name))) && !existsSync(join(root, FOLDER))) {
		return root;
	}
	const src = existsSync(join(root, FOLDER)) ? undefined : (readBook(root)?.src ?? docfxFolder(root) ?? visibleEntries(root).find(({ name }) => name.endsWith(".docc"))?.name);
	return src !== undefined && hasMarkdown(join(root, src)) ? join(root, src) : undefined;
}

function usualFolder(root: string): string | undefined {
	if (existsSync(join(root, FOLDER)) && (hasMarkdown(join(root, FOLDER)) || !OTHER_FOLDERS.some((name) => hasMarkdown(join(root, name))))) {
		return join(root, FOLDER);
	}
	if (hasCollections(root)) {
		return undefined;
	}
	const found = OTHER_FOLDERS.find((name) => hasMarkdown(join(root, name)));
	if (!found) {
		return onlyFolder(root);
	}
	const sphinx = join(root, found, "source");
	if (existsSync(join(sphinx, "conf.py")) && hasMarkdown(sphinx)) {
		return sphinx;
	}
	return leadsElsewhere(root, found) ? undefined : join(root, found);
}

/** Whether Jekyll makes pages from folders of its own, such as `_articles/`, so that docs/ is not what readers come for. */
function hasCollections(root: string): boolean {
	const settings = join(root, "_config.yml");
	const text = existsSync(settings) ? readFileSync(settings, "utf8") : "";
	const collections = /^collections:[^\n]*\n((?:[ \t#][^\n]*\n|\n)*)/m.exec(text)?.[1] ?? "";
	return [...collections.matchAll(/^[ \t]+([\w-]+):\s*\n[ \t]+output:\s*true/gm)].some(([, name]) => hasMarkdown(join(root, `_${name}`)));
}

/** Files at the top that are about the project, and not part of what it documents. */
const ABOUT = /^(?:readme|agents|claude|changelog|contributing|code[-_]of[-_]conduct|security|support|licen[cs]e|authors|governance|maintainers)\./i;
/** Names such as WRITING.md and TODO.md are for the people who work on the project. */
const LOUD = /^[A-Z][A-Z_-]+\.[a-z]+$/;
/** Folders whose name says that the site starts there. */
const STARTS = ["content", "pages", "routes", "docs"];
const FEWEST_PAGES = 5;
const ALMOST_ALL = 0.9;

/** The folder that nearly all pages are in, such as `src/routes/`, when nothing else at the top is about the subject. */
function onlyFolder(root: string): string | undefined {
	let dir = root;
	while (dir === root || !STARTS.includes(basename(dir))) {
		const entries = visibleEntries(dir);
		const folders = entries.filter((entry) => entry.isDirectory() && !NOT_CONTENT.includes(entry.name)).map(({ name }) => ({ name, pages: countPages(join(dir, name)) }));
		const hasPages = entries.some((entry) => entry.isFile() && PAGE.test(entry.name) && !(dir === root && (ABOUT.test(entry.name) || LOUD.test(entry.name))));
		const most = folders.reduce((sum, { pages }) => sum + pages, 0) * ALMOST_ALL;
		const main = folders.find(({ pages }) => pages >= FEWEST_PAGES && pages >= most);
		if (hasPages || !main || main.name.startsWith("_")) {
			break;
		}
		dir = join(dir, main.name);
	}
	return dir === root ? undefined : dir;
}

function countPages(dir: string): number {
	return visibleEntries(dir).reduce((sum, entry) => sum + (entry.isDirectory() ? countPages(join(dir, entry.name)) : Number(PAGE.test(entry.name))), 0);
}

/** Whether the README is about pages in other folders, so that docs/ only holds things such as the rules for contributors. */
function leadsElsewhere(root: string, folder: string): boolean {
	const readme = readmeOf(root);
	const text = readme ? readFileSync(join(root, readme), "utf8") : "";
	const linked = new Set([...text.matchAll(/\]\((?:\.?\/)?([^\s)#?:]+\/[^\s)#?:]+\.mdx?)/g)].map(([, path = ""]) => path));
	const inside = [...linked].filter((path) => path.startsWith(`${folder}/`)).length;
	const outside = [...linked].filter((path) => !path.startsWith(`${folder}/`) && existsSync(join(root, path))).length;
	return outside >= 5 && outside > inside;
}

function readmeBeside(root: string, content: string): string | undefined {
	return content.endsWith(".docc") || isWebsite(root) || fileNames(content).some((name) => FRONT.test(name)) ? undefined : readmeOf(root);
}

/** Whether the folder only has the website, so that its README says how to build that. */
function isWebsite(root: string): boolean {
	return fileNames(root).some((name) => /^(?:docusaurus|astro)\.config\.[cm]?[jt]s$/.test(name));
}

function readmeOf(root: string): string | undefined {
	return fileNames(root).find((name) => /^readme\.md$/i.test(name));
}

function fileNames(dir: string): string[] {
	return visibleEntries(dir).filter((entry) => entry.isFile()).map(({ name }) => name);
}

/** A picture from a notebook, which the engine saves as a file. */
const FROM_NOTEBOOK = /^notebook-\w+\.\w+$/;

/** Where a file of the site is: in the content folder, or elsewhere in the repository for a picture that a page took from there. */
export function assetFile({ content, project }: { content: string; project?: Project }, asset: string): string {
	if (!project || !asset.startsWith(OUTSIDE)) {
		return join(content, asset);
	}
	const name = asset.slice(OUTSIDE.length);
	return FROM_NOTEBOOK.test(name) ? join(project.cache, name) : join(project.root, name);
}

/** Whether a dev server may send this file: someone else's repository can have links to files of the person who opens it. */
export function maySend({ project }: { project?: Project }, file: string): boolean {
	if (!project?.loose || !existsSync(file)) {
		return true;
	}
	const real = realpathSync(file);
	return [project.root, project.cache].some((dir) => existsSync(dir) && real.startsWith(realpathSync(dir) + sep));
}

/** The repository around the content folder. */
export interface Project {
	root: string;
	/** The content folder, seen from the root. */
	place: string;
	/** Address of a file on the web, with {path} for its path. */
	web?: string;
	/** Folder for pictures from notebooks. */
	cache: string;
	/** Title of the README when it has none itself. */
	name?: string;
	/** The folder was not made for this site, so a link to a folder is one to the repository. */
	loose: boolean;
	/** Path from the root of the README that is the first page. */
	front?: string;
}

/** Pictures from outside of the content folder are published in this folder. */
export const OUTSIDE = "_files/";

function hasMarkdown(dir: string, ignore: string[] = [], prefix = ""): boolean {
	const entries = visibleEntries(dir).filter((entry) => !ignore.includes(prefix + entry.name));
	return (
		entries.some((entry) => !entry.isDirectory() && PAGE.test(entry.name)) ||
		entries.some((entry) => entry.isDirectory() && hasMarkdown(join(dir, entry.name), ignore, `${prefix}${entry.name}/`))
	);
}

function visibleEntries(dir: string): Dirent[] {
	if (!existsSync(dir)) {
		return [];
	}
	return readdirSync(dir, { withFileTypes: true }).filter(({ name }) => !name.startsWith(".") && name !== "node_modules");
}

/** Goes to the root of the site whatever its type. */
const PUBLIC = "public/";
/** Where `security.txt` and the files of other standards belong, so it is published although it starts with a dot. */
const WELL_KNOWN = ".well-known";
export const MEDIA = /\.(png|jpe?g|webp|avif|gif|svg|ico|mp4|webm|mov|mp3|ogg|wav|woff2?|ttf|otf|pdf)$/i;

/** Whether a path in the content folder is part of the site; the engine uses the same rules. */
export function isSiteFile(path: string, { isProject, ignore }: Pick<ContentFolder, "isProject" | "ignore">): boolean {
	const names = path.split("/");
	const hidden = names.some((name, i) => (name.startsWith(".") && name !== WELL_KNOWN) || name === "node_modules" || ignore.includes(names.slice(0, i + 1).join("/")));
	return !hidden && (!isProject || PAGE.test(path) || path.startsWith(PUBLIC) || MEDIA.test(path));
}

/** Says where the pages come from, when it is not the usual folder. */
export function contentNote(root: string, { dir, isProject, readme }: Omit<ContentFolder, "ignore" | "isFound">): string | undefined {
	if (isProject) {
		return `Pages come from ${displayPath(dir) === "." ? "this folder" : displayPath(dir)}. Add a content folder to keep them apart from other files.`;
	}
	return dir === join(root, FOLDER) ? undefined : `Pages come from ${displayPath(dir)}${readme ? `, and the first one is ${readme}` : ""}`;
}
