import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type Diagnostic, diagnosticPath, excerpt, located } from "./diagnostics";
import { codeLink, docsLink } from "./docs-links";
import { fileLink } from "./file-link";
import { LOGO_WIDTH, logo } from "./mark";
import { PACKAGE } from "./package-dir";
import { displayPath } from "./paths";
import { features, hyperlink } from "./terminal";

export interface Row {
	name: string;
	text: string;
}

/** Bun looks at the terminal, NO_COLOR and FORCE_COLOR. Asking `process.stdout` takes 10 ms longer. */
const colorEnabled = Bun.enableANSIColors;

function paint(open: number, close: number): (text: string) => string {
	return (text) => (colorEnabled ? `\x1b[${open}m${text}\x1b[${close}m` : text);
}

/** In as many colours as the terminal has. */
const ACCENT = colorEnabled ? (Bun.color("#4f7df5", "ansi") ?? "") : "";

export const color = {
	bold: paint(1, 22),
	dim: paint(2, 22),
	red: paint(31, 39),
	green: paint(32, 39),
	yellow: paint(33, 39),
	/** The blue of the butter in our logo. It is between light and dark, so it can be read on both kinds of terminal. */
	accent: (text: string) => (colorEnabled ? `${ACCENT}${text}\x1b[39m` : text),
};

const manifest = JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")) as { version: string; installFrom?: string };

export const VERSION: string = manifest.version;

/** The address this package came from when that is not npm, as in a release on GitHub. */
export const INSTALL_FROM: string | undefined = manifest.installFrom;

/** What a new project asks for to get this version. */
export const REQUIREMENT: string = INSTALL_FROM ?? `^${VERSION}`;

let hasBanner = false;

/** An empty line above an error, where the banner has not made one. */
export function space(): void {
	if (!hasBanner) {
		print("");
	}
}

/** Our logo with the command below the name, and the folder it works on. */
export function banner(command: string, root?: string): void {
	hasBanner = true;
	if (process.env.PANCAKEMD_AGAIN) {
		return;
	}
	console.log(`\n${masthead(root === undefined ? command : `${command} ${color.dim(basename(root))}`)}\n`);
}

/** Our logo with two lines beside it. A log without colours gets one plain line. */
export function masthead(text: string): string {
	if (!colorEnabled) {
		return `  PancakeMD v${VERSION}  ${text}`;
	}
	const [butter, eyes, rim] = logo();
	return `  ${butter}\n  ${eyes}  ${color.bold(docsLink("PancakeMD", ""))} ${color.dim(docsLink(VERSION, "reference/changelog/"))}\n  ${rim}  ${wrap(text, LOGO_WIDTH + 4)}`;
}

export function heading(title: string, note?: string): void {
	console.log(`  ${color.bold(title)}${note ? ` ${color.dim(note)}` : ""}`);
}

/** Names with what belongs to them, in two columns. */
export function rows(list: Row[]): void {
	const width = Math.max(...list.map(({ name }) => name.length));
	for (const { name, text } of list) {
		console.log(`    ${color.dim(name.padEnd(width))}  ${text}`);
	}
}

/** What to type next, one command per line. */
export function nextSteps(steps: string[], title = "Next"): void {
	heading(title);
	for (const step of steps) {
		console.log(`    ${color.accent(step)}`);
	}
	console.log("");
}

/** A bar for a part between 0 and 1. The smallest one still shows. */
export function bar(part: number, width: number): string {
	const halves = Math.max(1, Math.round(Math.min(1, part) * width * 2));
	return "━".repeat(halves >> 1) + (halves % 2 === 1 ? "╸" : "");
}

/** A path with its folders in the background, so that the name of the file stands out. */
export function pathText(path: string): string {
	const name = path.lastIndexOf("/") + 1;
	return name === 0 ? path : color.dim(path.slice(0, name)) + path.slice(name);
}

/** Asking for the width takes 7 ms, so only a text that may not fit does. A pipe has no width. */
export function terminalWidth(): number {
	return process.stdout.columns || Number.POSITIVE_INFINITY;
}

const SAFE_WIDTH = 40;

/** Breaks a text between words, with later lines below the first. `indent` is where the first one starts. */
export function wrap(text: string, indent: number, before = " ".repeat(indent)): string {
	if (indent + text.length <= SAFE_WIDTH || text.includes("\n")) {
		return text;
	}
	const width = Math.max(24, terminalWidth() - indent - 1);
	const lines = [""];
	for (const word of text.split(" ")) {
		const line = lines.at(-1) as string;
		if (line && Bun.stringWidth(line) + 1 + Bun.stringWidth(word) > width) {
			lines.push(word);
		} else {
			lines[lines.length - 1] = line ? `${line} ${word}` : word;
		}
	}
	return lines.join(`\n${before}`);
}

export function success(message: string): void {
	console.log(`  ${color.green("✓")} ${message}`);
}

export function info(message: string): void {
	console.log(`  ${color.accent("›")} ${message}`);
}

export function fail(message: string): void {
	process.stderr.write(`  ${color.red("✗")} ${message}\n`);
}

export function event(message: string): void {
	const time = new Date().toLocaleTimeString(undefined, { hour12: false });
	console.log(`  ${color.dim(time)}  ${message}`);
}

export function duration(millis: number): string {
	if (millis < 10) {
		return `${millis.toFixed(1)} ms`;
	}
	if (millis < 1000) {
		return `${millis.toFixed(0)} ms`;
	}
	return `${(millis / 1000).toFixed(2)} s`;
}

export function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function print(message: string): void {
	process.stderr.write(`${message}\n`);
}

export interface ReportOptions {
	contentDir: string;
	/** How many different problems to show. */
	limit?: number;
	/** How many other places with the same problem to name. */
	places?: number;
}

/** Of one kind of problem, this many are shown with their source. The others get one line each. */
const IN_FULL = 3;

/** Addresses can have thousands of characters. */
const LONG_WORD = /(\S{70})\S{20,}/g;

const readable = (message: string) => message.replace(LONG_WORD, "$1…");

/** Prints problems with their source line. The same problem on many pages is shown once, with the other places. */
export function report(list: Diagnostic[], { contentDir, limit = 10, places = 3 }: ReportOptions): void {
	const sorted = [...list].sort((a, b) => Number(b.level === "error") - Number(a.level === "error"));
	const groups = [...Map.groupBy(sorted, ({ level, message }) => `${level} ${message}`).values()];
	for (const kind of Map.groupBy(groups.slice(0, limit), ([first]) => `${first?.level} ${first?.code}`).values()) {
		const full = kind.length > IN_FULL + 1 ? kind.slice(0, IN_FULL) : kind;
		full.forEach((group) => printGroup(group, contentDir, places));
		printOthers(kind.slice(full.length), full, contentDir);
	}
	if (groups.length > limit) {
		print(color.dim(`  … and ${plural(groups.length - limit, "other problem")}. Run pancakemd check to see them all\n`));
	}
}

const markOf = ({ level }: Diagnostic) => (level === "error" ? color.red("✗") : color.yellow("▲"));

/** The path of the file with the line and column, which opens it there. */
function placeOf({ file = "", line, column }: Diagnostic, contentDir: string, parts = 3): string {
	const path = diagnosticPath(file, contentDir);
	return fileLink([displayPath(path), line, line && column].slice(0, parts).filter(Boolean).join(":"), path, line, column);
}

/** One line for each problem that is like the ones above it. Advice that was given there is not repeated. */
function printOthers(groups: Diagnostic[][], above: Diagnostic[][], contentDir: string): void {
	const [first] = groups[0] ?? [];
	if (!first) {
		return;
	}
	const known = new Set(above.map(([item]) => item?.hint));
	print(`  ${markOf(first)} ${color.bold(`${groups.length} more like this`)}  ${color.dim(codeLink(first.code))}`);
	const items = groups.map((group) => ({ item: located(group[0] as Diagnostic, contentDir), others: group.length - 1 }));
	for (const [file, list] of Map.groupBy(items, ({ item }) => item.file)) {
		if (file) {
			print(`    ${color.accent(placeOf(list[0]?.item as Diagnostic, contentDir, 1))}`);
		}
		const width = Math.max(...list.map(({ item }) => String(item.line ?? "").length));
		for (const { item, others } of list) {
			const path = diagnosticPath(item.file ?? "", contentDir);
			const line = item.line ? `${" ".repeat(width - String(item.line).length)}${fileLink(String(item.line), path, item.line, item.column)}` : " ".repeat(width);
			const advice = item.hint && !known.has(item.hint) ? `. ${item.hint}` : "";
			const more = others > 0 ? color.dim(` and in ${plural(others, "other place")}`) : "";
			print(`    ${width > 0 ? `${color.dim(`${line} │`)} ` : ""}${wrap(`${readable(item.message)}${advice}${more}`, width + 7)}`);
		}
	}
	print("");
}

function printGroup(group: Diagnostic[], contentDir: string, places: number): void {
	const item = located(group[0] as Diagnostic, contentDir);
	print(`  ${markOf(item)} ${wrap(`${color.bold(readable(item.message))}  ${color.dim(codeLink(item.code))}`, 4)}`);
	if (item.file) {
		print(`    ${color.accent(placeOf(item, contentDir))}${item.fix ? `  ${color.green("can be repaired")}` : ""}`);
	}
	printSource(item, contentDir);
	if (group.length > 1) {
		const others = group.slice(1, places + 1).map((other) => placeOf(located(other, contentDir), contentDir, 2));
		const rest = group.length - 1 - others.length;
		print(color.dim(`    ${wrap(`also in ${others.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`, 4)}`));
	}
	print("");
}

const LINE_WIDTH = 100;

/** The line below the text has the red or yellow of the terminal's own colours, as the text itself. */
function wavy(text: string, { level }: Diagnostic): string {
	const [number, paint] = level === "error" ? [1, color.red] : [3, color.yellow];
	return `\x1b[4:3m\x1b[58:5:${number}m${paint(text)}\x1b[59m\x1b[24m`;
}

function printSource(item: Diagnostic, contentDir: string): void {
	const source = excerpt(item, contentDir, 0);
	const text = source?.lines[0];
	if (!source || !text?.trim()) {
		item.hint && print(`    ${wrap(item.hint, 4)}`);
		return;
	}
	const gutter = String(source.line);
	const width = Math.max(24, Math.min(LINE_WIDTH, terminalWidth() - gutter.length - 8));
	const column = Math.max(1, item.column ?? text.search(/\S/) + 1);
	const cut = column > width - 20 ? column - Math.min(20, width >> 1) : 0;
	const shown = text.slice(cut, cut + width).replaceAll("\t", " ");
	const length = item.column ? (/^[\w:<./#%?=-]+/.exec(text.slice(column - 1))?.[0].length ?? 1) : text.trim().length;
	const start = column - 1 - cut;
	const size = Math.max(1, Math.min(length, shown.length - start));
	const space = " ".repeat(gutter.length);
	const isWavy = features().wavy;
	const line = isWavy ? shown.slice(0, start).padEnd(start) + wavy(shown.slice(start, start + size) || " ", item) + shown.slice(start + size) : shown;
	print(`    ${color.dim(`${gutter} │`)} ${line}${text.length > cut + width ? color.dim("…") : ""}`);
	if (!isWavy) {
		const paint = item.level === "error" ? color.red : color.yellow;
		print(`    ${color.dim(`${space} ${item.hint ? "│" : "╵"}`)} ${" ".repeat(start)}${paint("━".repeat(size))}`);
	}
	if (item.hint) {
		print(`    ${color.dim(`${space} ╰`)} ${wrap(item.hint, gutter.length + 7)}`);
	}
}

/** The count of errors and warnings, such as "1 error and 3 warnings". */
export function tally(list: Diagnostic[]): string {
	const errors = list.filter((item) => item.level === "error").length;
	const parts = [errors && plural(errors, "error"), list.length - errors && plural(list.length - errors, "warning")];
	return parts.filter(Boolean).join(" and ");
}

export function addresses(hostname: string, port: number, base: string): { local: string; network: string[] } {
	const local = `http://localhost:${port}${base}`;
	if (hostname !== "0.0.0.0" && hostname !== "::") {
		return { local: hostname === "localhost" ? local : `http://${hostname}:${port}${base}`, network: [] };
	}
	const { networkInterfaces } = require("node:os") as typeof import("node:os");
	const network = Object.values(networkInterfaces())
		.flat()
		.filter((net) => net && net.family === "IPv4" && !net.internal)
		.map((net) => `http://${net?.address}:${port}${base}`);
	return { local, network };
}

export function serving(urls: { local: string; network: string[] }, keys?: string): void {
	const network = urls.network.map((url) => ({ name: "Network", text: color.accent(hyperlink(url, url)) }));
	const none = { name: "Network", text: color.dim("add --host to open it on your phone") };
	rows([{ name: "Local", text: color.bold(color.accent(hyperlink(urls.local, urls.local))) }, ...(network.length > 0 ? network : [none]), ...(keys ? [{ name: "Keys", text: wrap(keys, 13).replaceAll("\u00a0", " ") }] : [])]);
	console.log("");
}

export function openBrowser(url: string): void {
	const command =
		process.platform === "darwin"
			? ["open", url]
			: process.platform === "win32"
				? ["cmd", "/c", "start", "", url]
				: ["xdg-open", url];
	try {
		Bun.spawn(command, { stdout: "ignore", stderr: "ignore" }).unref();
	} catch {
		info(`could not open a browser, visit ${url}`);
	}
}
