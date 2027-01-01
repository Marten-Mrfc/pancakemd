import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { PAGE, isSiteFile } from "../content";
import { fileFor } from "../dev/new-files";
import { yamlText } from "../dev/page-text";
import { fileLink } from "../file-link";
import { banner, color, info, pathText, plural, success } from "../log";
import { PACKAGE } from "../package-dir";
import { displayPath } from "../paths";
import { nearest } from "../suggest";
import { entries, nameOf, takenBy, today } from "./add";
import { BACK, askText, erase } from "./ask";
import { type Group, choose } from "./choose";
import { KINDS } from "./sections";
import { lines, sketch, tree } from "./sketch";

const KINDS_FOLDER = join(PACKAGE, "page-kinds");

/** A number in front gives a page its place, and is not in its address. */
const NUMBER = /^(\d{1,3})([-_. ]+)(?=\D)/;

interface Folder {
	/** From the content folder. Empty for the content folder itself. */
	path: string;
	pages: string[];
}

export interface NewPage {
	path?: string;
	kind?: string;
	title?: string;
}

export interface AddedPage {
	file: string;
	address: string;
}

/** Makes one page at a given address. Without a kind, it is an empty one. */
export async function addPage(root: string, { path = "", kind = "blank", title }: NewPage, options: { quiet?: boolean } = {}): Promise<AddedPage> {
	const config = await loadConfig(root);
	const text = readKind(kind);
	const clean = path.replace(/^\.?\//, "").replace(/\/$/, "").replace(PAGE, "");
	const at = kind === "post" && !clean.includes("/") ? `${blogFolder(config)}/${clean}` : clean;
	const added = write(config, splitPath(config, at), text, title);
	if (!options.quiet) {
		banner("add page", root);
		print(config, added);
	}
	return added;
}

function readKind(kind: string): string {
	if (!Object.hasOwn(KINDS, kind)) {
		const known = nearest(kind, Object.keys(KINDS));
		throw new Error(`There is no kind of page ${kind}. ${known ? `Did you mean ${color.bold(known)}?` : `Choose ${Object.keys(KINDS).join(", ")}`}`);
	}
	return readFileSync(join(KINDS_FOLDER, `${kind}.md`), "utf8");
}

function blogFolder({ content }: ResolvedConfig): string {
	const folder = takenBy("blog", content);
	if (!folder || !statSync(join(content, folder)).isDirectory()) {
		throw new Error(`There is no blog yet. Run ${color.bold("pancakemd add blog")} first.`);
	}
	return folder;
}

/** The folder as it is on the disk, which can have numbers in front, and the name of the page in it. */
function splitPath(config: ResolvedConfig, path: string): { folder: string; name: string } {
	const last = path.slice(path.lastIndexOf("/") + 1);
	const file = fileFor(config.base + path, config);
	if (!file) {
		const isThere = path && existsSync(join(config.content, `${path}.md`));
		throw new Error(isThere ? `${displayPath(join(config.content, `${path}.md`))} is there already` : `${path || "An empty text"} cannot be the address of a page. Write one such as guide/backup`);
	}
	return { folder: file.includes("/") ? dirname(file) : "", name: last };
}

function taken(config: ResolvedConfig, folder: string, name: string): string | undefined {
	const dir = join(config.content, folder);
	return existsSync(dir) ? entries(dir).find((entry) => nameOf(entry) === name.replace(NUMBER, "").toLowerCase())?.name : undefined;
}

/** Where the other pages have a number for their place, this one gets the next. */
export function numbered(pages: string[], name: string): string {
	const found = pages.map((page) => NUMBER.exec(page)).filter((match) => match !== null);
	const others = pages.filter((page) => !isHome(page));
	if (found.length === 0 || found.length < others.length || NUMBER.test(name)) {
		return name;
	}
	const last = found.reduce((a, b) => (Number(b[1]) > Number(a[1]) ? b : a));
	return String(Number(last[1]) + 1).padStart((last[1] as string).length, "0") + last[2] + name;
}

function write(config: ResolvedConfig, { folder, name }: { folder: string; name: string }, text: string, title?: string): AddedPage {
	const old = taken(config, folder, name);
	if (old) {
		throw new Error(`${displayPath(join(config.content, folder, old))} is there already`);
	}
	const dir = join(config.content, folder);
	const pages = existsSync(dir) ? entries(dir).map((entry) => entry.name) : [];
	const file = [folder, `${numbered(pages, name)}.md`].filter(Boolean).join("/");
	const words = name.replace(NUMBER, "").replaceAll(/[-_]+/g, " ");
	const heading = title?.trim() || words.charAt(0).toUpperCase() + words.slice(1);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(config.content, file), text.replace("{{title}}", () => yamlText(heading)).replaceAll("{{today}}", today()), { flag: "wx" });
	return { file, address: addressOf(config, folder, name) };
}

function addressOf({ base }: ResolvedConfig, folder: string, name: string): string {
	const parts = [...folder.split("/"), /^(?:index|readme)$/i.test(name) ? "" : name].filter(Boolean);
	return `${base}${parts.map((part) => `${part.replace(NUMBER, "").toLowerCase()}/`).join("")}`;
}

const isHome = (file: string) => /^(?:index|readme)\./i.test(file);

/** What a title becomes in an address. */
export function slugOf(title: string): string {
	const letters = title.normalize("NFD").replaceAll(/(?<=[a-z])\p{M}+/giu, "").normalize("NFC").toLowerCase();
	return letters.replaceAll(/['’]/g, "").replaceAll(/[^\p{L}\p{N}]+/gu, "-").replaceAll(/^-|-$/g, "").replace(NUMBER, "");
}

/** The folders that have pages, the content folder first. Translations and the glossary have their own commands. */
export function pageFolders(config: ResolvedConfig): Folder[] {
	const { content, contentIsProject: isProject, contentIgnore: ignore, translations, versions } = config;
	const others = new Set([...translations, ...versions.flatMap(({ path }) => path ?? []), "glossary"]);
	const walk = (path: string): Folder[] => {
		const dir = join(content, path);
		const found = readdirSync(dir, { withFileTypes: true }).filter(({ name }) => !name.startsWith(".") && isSiteFile([path, name].filter(Boolean).join("/"), { isProject, ignore }));
		const pages = found.filter((entry) => entry.isFile() && PAGE.test(entry.name)).map(({ name }) => name).sort((a, b) => Number(isHome(b)) - Number(isHome(a)) || a.localeCompare(b));
		const inside = found.filter((entry) => entry.isDirectory() && (path || !others.has(entry.name))).map(({ name }) => name).sort();
		const below = inside.flatMap((name) => walk([path, name].filter(Boolean).join("/")));
		return pages.length > 0 || below.length > 0 || path === "" ? [{ path, pages }, ...below] : below;
	};
	return walk("");
}

function kindGroups(hasBlog: boolean): Group<string>[] {
	const items = Object.entries(KINDS).filter(([kind]) => kind !== "post" || hasBlog);
	return [{ items: items.map(([kind, about]) => ({ name: kind, value: kind, preview: (width) => [...lines(about, width).map(color.accent), "", ...sketch(readKind(kind).replace("{{title}}", "The title of your page").replace("{{today}}", today()), width)] })) }];
}

const NEW = Symbol("new folder");
const SHOWN = 12;

function folderGroups(config: ResolvedConfig, folders: Folder[]): Group<Folder | typeof NEW>[] {
	const isSectioned = folders.length > 1 && folders[0]?.pages.every(isHome);
	const items = folders.map((folder) => ({
		name: folder.path || "content",
		note: plural(folder.pages.length, "page"),
		value: folder,
		preview: (width: number) => {
			const before = folder.pages.length > SHOWN ? [`  ${color.dim(`… ${folder.pages.length - SHOWN} more`)}`] : [];
			const name = `${numbered(folder.pages, "your-new-page")}.md`;
			const note = folder.path === "" && isSectioned ? ["", ...lines("A page here puts the whole site in one sidebar. In a folder, it goes in the sidebar of that section.", width).map(color.yellow)] : [];
			return [color.dim(addressOf(config, folder.path, "your-new-page")), "", ...before, ...tree([...folder.pages.slice(-SHOWN), name], (file) => file === name), ...note];
		},
	}));
	const folder = { name: "a new folder", value: NEW as typeof NEW, preview: (width: number) => [...lines("Makes a folder, which becomes a section or a group in the sidebar.", width), "", ...tree(["your-folder/your-new-page.md"])] };
	return [{ items }, { items: [folder] }];
}

/** Asks what page it is, where it goes and what it is called. Escape goes one question back. */
export async function askPage(root: string, given: NewPage = {}, back = false): Promise<typeof BACK | undefined> {
	const config = await loadConfig(root);
	if (!back) {
		banner("add page", root);
	}
	const hasBlog = entries(config.content).some((entry) => entry.isDirectory() && nameOf(entry) === "blog");
	const answers = { kind: given.kind, folder: undefined as string | undefined, title: given.title };
	const folders = pageFolders(config);

	const askKind = async () => {
		const kind = await choose("What kind of page?", kindGroups(hasBlog), { back });
		answers.kind = kind === BACK ? undefined : kind;
		return kind;
	};
	const askFolder = async (): Promise<string | typeof BACK> => {
		const folder = await choose("Where does it go?", folderGroups(config, folders), { back: true });
		if (folder !== NEW) {
			answers.folder = folder === BACK ? undefined : folder.path;
			return folder === BACK ? BACK : folder.path;
		}
		const name = await askText("What is the folder called?", "guide", (text) => (slugOf(text) ? undefined : "Use letters or digits"), { back: true, hint: (text) => addressOf(config, slugOf(text), "your-new-page") });
		if (name === BACK) {
			erase(1);
			return askFolder();
		}
		erase(2);
		answers.folder = slugOf(name);
		success(`In ${color.accent(`${answers.folder}/`)}`);
		return answers.folder;
	};
	const askTitle = async () => {
		const folder = answers.folder ?? "";
		const check = (text: string) => {
			const name = slugOf(text);
			const old = name && taken(config, folder, name);
			return name ? old && `${displayPath(join(config.content, folder, old))} is there already` : "Give the page a title";
		};
		const title = await askText("What is the title?", "", check, { back: true, hint: (text) => addressOf(config, folder, slugOf(text) || "…") });
		answers.title = title === BACK ? undefined : title;
		return title;
	};

	const questions = [
		...(given.kind ? [] : [askKind]),
		...(given.path ? [] : [async () => (answers.kind === "post" ? (answers.folder = blogFolder(config)) : askFolder()), askTitle]),
	];
	for (let at = 0; at < questions.length; ) {
		const answer = await questions[at]?.();
		if (answer !== BACK) {
			at++;
			continue;
		}
		// A post has its place already, so that question left no line behind.
		const isSkipped = answers.kind === "post" && at === questions.length - 1;
		at -= isSkipped ? 2 : 1;
		if (at < 0) {
			return BACK;
		}
		erase(1);
	}
	console.log("");
	const text = readKind(answers.kind ?? "blank");
	const added = given.path
		? await addPage(root, { ...given, kind: answers.kind }, { quiet: true })
		: write(config, { folder: answers.folder ?? "", name: slugOf(answers.title ?? "") }, text, answers.title);
	print(config, added);
	return undefined;
}

function print({ content, nav, outline }: ResolvedConfig, { file, address }: AddedPage): void {
	success(`Added a page at ${color.accent(address)}\n`);
	console.log(`    ${fileLink(pathText(displayPath(join(content, file))), join(content, file))}\n`);
	if (outline && !nav) {
		info(`${displayPath(join(content, outline))} has the order of your pages. Add the new one there to show it in the sidebar\n`);
	}
}
