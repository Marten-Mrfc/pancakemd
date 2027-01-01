import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { isSiteFile } from "../content";
import { editionEngine, loadEdition, openEditions } from "../editions";
import { banner, color, info, pathText, plural, report, success } from "../log";
import { displayPath, slashes } from "../paths";
import type { Diagnostic } from "../types";
import { check } from "./check";

const MARKDOWN = /\.(?:mdx?|markdown|[qr]md|livemd)$/i;

/** One folder of pages: the content folder itself, or a language in it. Paths in it start there. */
interface Edition {
	/** Such as "" or "nl/". */
	folder: string;
	/** Files by address, such as "/guide/start/". */
	sources: Map<string, string>;
	routes: Map<string, string>;
	/** The file that a link leads to, also when it has only the name of a page. */
	linked: (link: string, path: string, isName: boolean) => string | null;
}

export interface Move {
	/** Files that got another place, from the content folder. */
	moved: [from: string, to: string][];
	/** How many links were changed, and in how many files. */
	links: number;
	files: number;
	redirects: string[];
	/** What was fine before, and is not now. */
	problems: Diagnostic[];
}

/** Gives a page or a folder another place, and brings along what points at it. */
export async function move(root: string, from: string, to: string, options: { redirect?: boolean; quiet?: boolean } = {}): Promise<Move> {
	const config = await loadConfig(root);
	if (!options.quiet) {
		banner("move", root);
	}
	const before = await check(root, { quiet: true });
	const old = openSite(config);
	const moves = plan(config, old, from, to);
	const texts = new Map(textFiles(config).map((file) => [file, readFileSync(join(config.content, file), "utf8")]));
	const targets = new Map([...texts].map(([file, text]) => [file, linkedFiles(text, file, old)]));
	const moved = old.flatMap(({ folder }) => [...moves].filter(([path]) => existsSync(join(config.content, folder + path))).map(([a, b]): [string, string] => [folder + a, folder + b]));
	const now = relocated(config, moved);
	const writes = new Map<string, string>();
	const places = new Map(moved);
	const redirects: string[] = [];
	let links = 0;
	let files = 0;
	for (const [file, text] of texts) {
		const index = editionOf(old, file);
		const edition = old[index] as Edition;
		const path = file.slice(edition.folder.length);
		const next = { ...(now[index] as Edition), moves, path: moves.get(path) ?? path };
		const result = withLinks(text, path, edition, next, config, old[0] as Edition, targets.get(file) ?? new Map());
		const was = edition.routes.get(path);
		const is = next.routes.get(next.path);
		const isOtherAddress = places.has(file) && options.redirect !== false && was !== undefined && is !== undefined && was !== is;
		const after = isOtherAddress ? withRedirect(result.text, was, is) : result.text;
		if (isOtherAddress) {
			redirects.push(`/${edition.folder}${was.slice(1)}`);
		}
		links += result.count;
		files += Number(result.count > 0);
		if (after !== text) {
			writes.set(join(config.content, places.get(file) ?? file), after);
		}
	}
	writes.forEach((text, file) => writeFileSync(file, text));
	const inConfig = updateConfig(config, moves, old[0] as Edition, now[0] as Edition);
	links += inConfig;
	files += Number(inConfig > 0);

	const key = ({ code, message }: Diagnostic) => `${code} ${message}`;
	const known = new Set(before.map(key));
	const problems = (await check(root, { quiet: true })).filter((problem) => !known.has(key(problem)));
	const result: Move = { moved, links, files, redirects, problems };
	if (!options.quiet) {
		print(result, config);
	}
	return result;
}

function print({ moved, links, files, redirects, problems }: Move, config: ResolvedConfig): void {
	const [first] = moved;
	const what = moved.length === 1 && first ? `${pathText(first[0])} ${color.dim("→")} ${pathText(first[1])}` : plural(moved.length, "file");
	success(`Moved ${what}\n`);
	info(links > 0 ? `Changed ${plural(links, "link")} in ${plural(files, "file")}` : "No links had to change");
	if (redirects.length > 0) {
		info(`Old addresses lead to the new ones: ${redirects.slice(0, 3).join(", ")}${redirects.length > 3 ? ` and ${redirects.length - 3} more` : ""}`);
	}
	console.log("");
	if (problems.length > 0) {
		report(problems, { contentDir: config.content });
	}
}

function openSite(config: ResolvedConfig): Edition[] {
	const editions = openEditions(config, false, []).filter(({ checkout }) => !checkout);
	return editions.map((edition, index) => {
		const { engine } = loadEdition(Object.assign(edition, { index }), editionEngine(edition, { images: false, drafts: true }));
		const pages = engine.pages().map((json) => JSON.parse(json) as { route: string; source: string });
		return {
			folder: edition.folder,
			sources: new Map(pages.map(({ route, source }) => [route, source])),
			routes: new Map(pages.map(({ route, source }) => [source, route])),
			linked: (link, path, isName) => engine.linked(link, path, isName),
		};
	});
}

function editionOf(editions: Edition[], file: string): number {
	const index = editions.findIndex(({ folder }) => folder && file.startsWith(folder));
	return Math.max(0, index);
}

/** Every file that moves, with its new place. A translation goes along with its original. */
function plan(config: ResolvedConfig, editions: Edition[], from: string, to: string): Map<string, string> {
	const { content } = config;
	const inContent = (path: string) => slashes(relative(content, path));
	const start = [resolve(from), resolve(content, from), resolve(content, `${from}.md`)].find((path) => existsSync(path) && !inContent(path).startsWith(".."));
	if (!start || start === content) {
		throw new Error(`There is no page or folder ${from} in ${displayPath(content)}`);
	}
	const isFolder = statSync(start).isDirectory();
	const isFromHere = start === resolve(from) && !inContent(resolve(to)).startsWith("..");
	let end = isFromHere ? resolve(to) : resolve(content, to);
	const isOnlyCapitals = isSameFile(start, end) || isSameFile(start, `${end}.md`);
	if (isOnlyCapitals && isFolder) {
		throw new Error(`This computer sees no difference between ${from} and ${to}. Move it to another name first`);
	}
	if (/[\\/]$/.test(to) || (existsSync(end) && statSync(end).isDirectory() && !isOnlyCapitals)) {
		end = join(end, inContent(start).split("/").pop() as string);
	} else if (!isFolder && !MARKDOWN.test(end) && MARKDOWN.test(start)) {
		end += ".md";
	}
	if (inContent(end).startsWith("..")) {
		throw new Error(`${to} is not in ${displayPath(content)}, so it would not be a page any more`);
	}
	if (slashes(end).startsWith(`${slashes(start)}/`)) {
		throw new Error(`${from} cannot move into itself`);
	}
	const folder = editions[editionOf(editions, inContent(start))]?.folder ?? "";
	const strip = (path: string) => (inContent(path).startsWith(folder) ? inContent(path).slice(folder.length) : inContent(path));
	const files = isFolder ? [...new Bun.Glob("**/*").scanSync({ cwd: start, dot: true })].map(slashes) : [""];
	const moves = new Map(files.map((file) => [posix.join(strip(start), file), posix.join(strip(end), file)]));
	const taken = isOnlyCapitals ? [] : editions.flatMap((edition) => [...moves].filter(([a, b]) => existsSync(join(content, edition.folder, a)) && existsSync(join(content, edition.folder, b))).map(([, b]) => edition.folder + b));
	if (taken[0] !== undefined) {
		throw new Error(`There already is a file ${taken[0]}`);
	}
	return moves;
}

function textFiles({ content, contentIsProject: isProject, contentIgnore: ignore }: ResolvedConfig): string[] {
	const files = [...new Bun.Glob("**/*").scanSync({ cwd: content, dot: true })].map(slashes);
	return files.filter((file) => MARKDOWN.test(file) && isSiteFile(file, { isProject, ignore })).sort();
}

/** Moves the files and opens the site as it is then. When something goes wrong, all files are where they were. */
function relocated(config: ResolvedConfig, moved: [from: string, to: string][]): Edition[] {
	const done: [from: string, to: string][] = [];
	try {
		for (const [from, to] of moved) {
			relocate(config.content, from, to);
			done.push([from, to]);
		}
		return openSite(config);
	} catch (error) {
		done.reverse().forEach(([from, to]) => relocate(config.content, to, from));
		throw error;
	}
}

/** A file that only gets other capitals is already at its new place on macOS and Windows. */
function isSameFile(a: string, b: string): boolean {
	return a !== b && a.toLowerCase() === b.toLowerCase() && existsSync(a) && existsSync(b) && statSync(a).ino === statSync(b).ino;
}

function relocate(content: string, from: string, to: string): void {
	mkdirSync(dirname(join(content, to)), { recursive: true });
	renameSync(join(content, from), join(content, to));
	for (let folder = dirname(join(content, from)); folder !== content && readdirSync(folder).length === 0; folder = dirname(folder)) {
		rmdirSync(folder);
	}
}

interface Next extends Edition {
	moves: Map<string, string>;
	/** Where the file with the links is now. */
	path: string;
}

/** Places where an address can stand: in a link or picture, in a definition of a link, and in a prop or an option. */
const PLACES = [
	/(?<=\]\(\s*<)[^>\n]+(?=>)/g,
	/(?<=\]\(\s*)[^\s<>()]+(?:\([^\s()]*\)[^\s()]*)*(?=[\s)])/g,
	/(?<=^\s*\[[^\]\n]+\]:\s+)\S+/g,
	/(?<=[\s{](?:href|src|to|file|from|poster|image|cover|light|dark)=(["']))[^"'\n]+(?=\1)/g,
	/(?<=[\s{](?:href|src|to|file|from|poster|image|cover|light|dark)=)[^\s"'{}>]+/g,
];
const IN_FENCE = [/(?<=\sfile=(["']))[^"'\n]+(?=\1)/g, /(?<=\sfile=)[^\s"'{}]+/g];
const IN_FRONTMATTER = [/(?<=^[\s-]*[\w-]+:\s+(["']?))[^\s"']*[./][^\s"']*(?=\1\s*$)/g, /(?<=^\s*-\s+(["']?))[^\s"']*[./][^\s"']*(?=\1\s*$)/g];

/** A link between double brackets, as in Obsidian and wikis. The page comes first, or behind the text. */
const BY_NAME = /(?<=(?<!\\)\[\[)([^[\]|#\\\n]+)(?:#[^[\]|\n]*)?(?:\\?\|([^[\]|#\n]+))?/g;

/** Files behind the links on a page, by the link as it is written. A name only leads to them while they are in their old place. */
function linkedFiles(text: string, file: string, editions: Edition[]): Map<string, string> {
	const { folder, linked } = editions[editionOf(editions, file)] as Edition;
	const path = file.slice(folder.length);
	const found = new Map<string, string>();
	changeLinks(text, (url, isName) => {
		const target = isName || !IS_ELSEWHERE.test(url) ? linked(url.replace(/[?#].*$/s, ""), path, isName) : null;
		if (target !== null) {
			found.set(`${isName} ${url}`, target);
		}
		return target === null ? undefined : url;
	});
	return found;
}

function withLinks(text: string, path: string, old: Edition, next: Next, config: ResolvedConfig, main: Edition, targets: Map<string, string>): { text: string; count: number } {
	return changeLinks(text, (url, isName) => {
		const target = targets.get(`${isName} ${url}`);
		const byPath = isName ? undefined : newAddress(url, path, old, next, config, main);
		return byPath ?? (target === undefined ? undefined : newName(url, isName, next.moves.get(target) ?? target, next));
	});
}

/** A link that has no path, such as `[[Setup]]`: as it is while that still works, else with the new name, else with the path. */
function newName(url: string, isName: boolean, target: string, { linked, path }: Next): string {
	const [, given = "", suffix = ""] = /^([^?#]*)(.*)$/s.exec(url) ?? [];
	const ending = MARKDOWN.exec(given)?.[0] ?? "";
	const folder = given.slice(0, given.lastIndexOf("/") + 1);
	const names = [nameOf(target), posix.basename(target).replace(MARKDOWN, "")].map((name) => folder + name + ending);
	const beside = posix.relative(posix.dirname(path), target);
	const full = isName ? [target.replace(MARKDOWN, ""), target] : [beside.startsWith(".") ? beside : `./${beside}`];
	const write = (link: string) => (isName ? link : encoded(link, given));
	const works = [given, ...[...names, ...full].map(write)].find((link) => linked(link, path, isName) === target);
	return (works ?? given) + suffix;
}

/** Gives every link on a page to `change`, which answers with the new one. Undefined when it leads to nothing on this site. */
function changeLinks(text: string, change: (url: string, isName: boolean) => string | undefined): { text: string; count: number } {
	const lines = text.split("\n");
	const end = lines[0]?.trim() === "---" ? lines.findIndex((line, index) => index > 0 && line.trim() === "---") : -1;
	let count = 0;
	let fence: string | undefined;
	const changed = lines.map((line, index) => {
		const mark = /^[\s>]*(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,})/.exec(line)?.[1];
		let places = index < end ? IN_FRONTMATTER : PLACES;
		if (index > end && fence) {
			fence = mark?.startsWith(fence) && /^[\s>]*[`~]+\s*$/.test(line) ? undefined : fence;
			return line;
		}
		if (index > end && mark) {
			fence = mark;
			places = IN_FENCE;
		}
		const visible = places === PLACES ? line.replace(/(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g, (code) => "\0".repeat(code.length)) : line;
		const edits = new Map<number, [length: number, url: string]>();
		for (const { 0: url, index: at } of places.flatMap((place) => [...visible.matchAll(place)])) {
			const better = edits.has(at) ? undefined : change(url, false);
			if (better !== undefined && better !== url) {
				edits.set(at, [url.length, better]);
			}
		}
		for (const { 0: whole, 1: first = "", 2: second, index: at } of places === PLACES ? visible.matchAll(BY_NAME) : []) {
			const better = change(first.trim(), true);
			const [name, start, answer] = better === undefined && second ? [second, at + whole.length - second.length, change(second.trim(), true)] : [first, at, better];
			if (answer !== undefined && answer !== name.trim()) {
				edits.set(start, [name.length, answer]);
			}
		}
		count += edits.size;
		return [...edits].sort((a, b) => b[0] - a[0]).reduce((result, [at, [length, url]]) => result.slice(0, at) + url + result.slice(at + length), line);
	});
	return { text: changed.join("\n"), count };
}

/** On the web, on the page itself, or a name that another tool gives a folder. */
const IS_ELSEWHERE = /^(?:[a-z][a-z\d+.-]*:|\/\/|#|@|\?)/i;

/** The same address after the move, written in the same way. Undefined when it does not lead to anything of this site. */
function newAddress(url: string, path: string, old: Edition, next: Next, { base, content }: ResolvedConfig, main: Edition): string | undefined {
	if (IS_ELSEWHERE.test(url)) {
		return undefined;
	}
	const [, given = "", suffix = ""] = /^([^?#]*)(.*)$/s.exec(url) ?? [];
	const isRooted = given.startsWith("/");
	const hasBase = isRooted && base !== "/" && given.startsWith(base);
	const plain = decoded(hasBase ? given.slice(base.length) : given.replace(/^\/+/, ""));
	const target = posix.normalize(isRooted ? plain || "." : posix.join(posix.dirname(path), plain));
	const file = target.replace(/\/$/, "");
	const isFile = (place: string) => [old.folder, main.folder].some((folder) => existsSync(join(content, folder, next.moves.get(place) ?? place)) && !statSync(join(content, folder, next.moves.get(place) ?? place)).isDirectory());

	let to: string;
	if (!given.endsWith("/") && isFile(file)) {
		to = next.moves.get(file) ?? file;
	} else {
		const route = file === "." ? "/" : `/${file}/`;
		const named = MARKDOWN_ENDS.map((ending) => file + ending).find((name) => old.routes.has(name));
		const source = old.sources.get(route) ?? named;
		const address = source && next.routes.get(next.moves.get(source) ?? source);
		if (!address) {
			return undefined;
		}
		to = `${address.slice(1, -1)}${given.endsWith("/") ? "/" : ""}` || "/";
	}
	if (isRooted) {
		return encoded(`${hasBase ? base : "/"}${to.replace(/^\/$/, "")}`, given) + suffix;
	}
	const isSlashed = to.endsWith("/");
	const short = posix.relative(posix.dirname(next.path), to === "/" ? "." : to) || ".";
	const isDotted = given.startsWith("./") || (given.startsWith("../") && !short.startsWith("."));
	return encoded(`${isDotted && !short.startsWith(".") ? "./" : ""}${short}${isSlashed ? "/" : ""}`, given) + suffix;
}

const MARKDOWN_ENDS = [".md", ".mdx", ".markdown"];

function decoded(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

function encoded(path: string, like: string): string {
	return like.includes(" ") ? path : path.replaceAll("%", "%25").replaceAll(" ", "%20").replaceAll("#", "%23").replaceAll("?", "%3F");
}

/** Adds the old address to `redirectFrom`, and takes the new one out of it for a page that moves back. */
export function withRedirect(text: string, from: string, to: string): string {
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	const end = lines[0]?.trim() === "---" ? lines.findIndex((line, index) => index > 0 && line.trim() === "---") : -1;
	if (end < 0) {
		return ["---", `redirectFrom: ${from}`, "---", "", ...lines].join(eol);
	}
	const at = lines.findIndex((line, index) => index < end && /^redirectFrom:/.test(line));
	if (at < 0) {
		return lines.toSpliced(end, 0, `redirectFrom: ${from}`).join(eol);
	}
	const next = lines.findIndex((line, index) => index > at && !/^\s*-\s|^\s+\S/.test(line));
	const given = lines.slice(at, next).join("\n").replace(/^redirectFrom:/, "");
	const known = (given.match(/[^\s,"'[\]]+/g) ?? []).filter((address) => address !== "-");
	const clean = (address: string) => address.replace(/^\/|\/$/g, "");
	const all = [...new Set([...known.filter((address) => clean(address) !== clean(to)), from])];
	return lines.toSpliced(at, next - at, all.length === 1 ? `redirectFrom: ${all[0]}` : `redirectFrom: [${all.join(", ")}]`).join(eol);
}

/** Paths and addresses of pages in the config, and a name in `nav` when it stands there once. Says how many changed. */
function updateConfig({ file }: ResolvedConfig, moves: Map<string, string>, before: Edition, after: Edition): number {
	if (!file || !existsSync(file)) {
		return 0;
	}
	const written = readFileSync(file, "utf8");
	let text = written;
	let count = 0;
	const change = (from: string, to: string) => {
		text = text.replace(new RegExp(`(["'\`])(\\.?/)?${RegExp.escape(from)}(#[^"'\`]*)?\\1`, "g"), (_, quote, start = "", anchor = "") => {
			count++;
			return `${quote}${start}${to}${anchor}${quote}`;
		});
	};
	for (const [from, to] of moves) {
		change(from, to);
		const [address, next] = [before.routes.get(from), after.routes.get(to)];
		if (address && next && address !== "/" && address !== next) {
			change(address, next);
			change(address.slice(0, -1), next.slice(0, -1));
		}
		const [old, now] = [from, to].map((path) => nameOf(path)) as [string, string];
		const isOnce = text.split(new RegExp(`["'\`]${RegExp.escape(old)}["'\`]`)).length === 2;
		if (MARKDOWN.test(from) && posix.dirname(from) === posix.dirname(to) && old !== now && isOnce) {
			change(old, now);
		}
	}
	for (const [old, now] of sections(moves)) {
		const key = new RegExp(`(?<=[{,\\s])(["']?)${RegExp.escape(old)}\\1(?=\\s*:\\s*\\[)`, "g");
		if (text.match(key)?.length === 1) {
			text = text.replace(key, () => (/^[a-z_$][\w$]*$/i.test(now) && !file.endsWith(".json") ? now : JSON.stringify(now)));
			count++;
		}
	}
	if (text !== written) {
		writeFileSync(file, text);
	}
	return count;
}

/** Folders directly in the content folder that got another name, which `nav` has as the name of a section. */
function sections(moves: Map<string, string>): Map<string, string> {
	const tops = [...moves].filter(([from, to]) => from.includes("/") && to.includes("/")).map(([from, to]) => [from, to].map((path) => nameOf(path.slice(0, path.indexOf("/")))) as [string, string]);
	return new Map(tops.every(([from, to]) => from === tops[0]?.[0] && to === tops[0]?.[1]) && [...moves].every(([from, to]) => from.slice(from.indexOf("/")) === to.slice(to.indexOf("/"))) ? tops.filter(([from, to]) => from !== to) : []);
}

/** The name of a page as `nav` has it: without the number in front and without its ending. */
const nameOf = (path: string) => posix.basename(path).replace(MARKDOWN, "").replace(/^\d{1,3}[-_. ]+(?=\D)/, "");
