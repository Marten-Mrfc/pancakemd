import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import type { ResolvedConfig } from "../config";
import { PAGE } from "../content";

/** What somebody clicked on a page. */
export interface Clicked {
	/** The file of the page. */
	file: string;
	/** As the page shows it. */
	text: string;
	tag: string;
	/** How many parts of the page with the same text come before it. */
	before?: number;
}

/** The lines that a part of a page was written as. */
export interface Written {
	file: string;
	/** The first line, counted from 1. */
	line: number;
	markdown: string;
}

interface Piece {
	kind: "text" | "code" | "field";
	/** Position of the first line, and of the one after the last. */
	start: number;
	end: number;
}

/** Less alike than this, and it is another text. */
const ALIKE = 0.6;
const FENCE = /^[ \t>]*(`{3,}|~{3,})/;
const ITEM = /^[ \t>]*(?:[-*+]|\d+[.)])[ \t]/;
const ALONE = /^[ \t>]*(?:#{1,6}[ \t]|:{2,}|\||<\/?[A-Za-z][^>]*>\s*$)/;
/** The first line of an aside as GitHub writes it, which can have a title. */
const ALERT = /^[ \t]*>[ \t>]*\[!\w+\]/;
const FIELD = /^(title|description):[ \t]*(.*)$/;
const INCLUDE = /^[ \t]*::include\{[^}]*?file=["']([^"'#]+)[^}]*\}/gm;

/** Finds the lines for a part of a page, in its file or in one that it includes. */
export function findText(clicked: Clicked, config: ResolvedConfig): Written | undefined {
	const files = filesOf(clicked.file, config);
	const wanted = clicked.tag === "pre" ? undefined : words(clicked.text);
	const found = files.flatMap((file, order) => {
		const lines = readFileSync(file, "utf8").split(/\r?\n/);
		return pieces(lines).flatMap((piece) => {
			const shown = lines.slice(piece.start, piece.end);
			const isCode = piece.kind === "code";
			if (isCode !== (wanted === undefined)) {
				return [];
			}
			const score = wanted ? likeness(wanted, words(plain(piece.kind === "field" ? fieldValue(shown[0] ?? "") : shown.join("\n")))) : likeness(words(clicked.text), words(shown.join("\n")));
			return score >= ALIKE ? [{ file, order, piece, shown, score: score + bonus(piece, shown, clicked.tag) }] : [];
		});
	});
	const best = Math.max(...found.map(({ score }) => score));
	const same = found.filter(({ score }) => score === best).sort((a, b) => a.order - b.order);
	const match = same[clicked.before ?? 0] ?? same[0];
	return match && { file: match.file, line: match.piece.start + 1, markdown: match.piece.kind === "field" ? fieldValue(match.shown[0] ?? "") : match.shown.join("\n") };
}

/** Writes new text over what `findText` gave. Undefined when the file has something else there by now. */
export function writeText({ file, line, markdown }: Written, next: string, config: ResolvedConfig): boolean {
	if (!isOurs(file, config)) {
		return false;
	}
	const text = readFileSync(file, "utf8");
	const end = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	const at = line - 1;
	const field = FIELD.exec(lines[at] ?? "");
	if (field && isInFrontmatter(lines, at) && fieldValue(lines[at] ?? "") === markdown) {
		lines[at] = `${field[1]}: ${yamlText(next.replace(/\s+/g, " ").trim())}`;
	} else {
		const old = markdown.split("\n");
		if (lines.slice(at, at + old.length).join("\n") !== markdown) {
			return false;
		}
		const added = next.replace(/\r/g, "").replace(/\s+$/, "");
		const isGone = added === "" && !lines[at + old.length]?.trim();
		lines.splice(at, old.length + Number(isGone), ...(added === "" ? [] : added.split("\n")));
	}
	writeFileSync(file, lines.join(end));
	return true;
}

/** The page and what it includes, as far as those are files with text in the content folder. */
function filesOf(page: string, config: ResolvedConfig): string[] {
	const files = new Set<string>();
	const add = (file: string) => {
		if (files.has(file) || !isOurs(file, config)) {
			return;
		}
		files.add(file);
		for (const [, path = ""] of readFileSync(file, "utf8").matchAll(INCLUDE)) {
			add(path.startsWith("/") ? join(config.content, path) : resolve(dirname(file), path));
		}
	};
	add(page);
	return [...files];
}

export function isOurs(file: string, { content }: ResolvedConfig): boolean {
	return typeof file === "string" && PAGE.test(file) && !/\.(?:ipynb|csv)$/i.test(file) && existsSync(file) && realpathSync(file).startsWith(realpathSync(content) + sep);
}

/** Every paragraph, heading, item of a list, row of a table and code block. */
function pieces(lines: string[]): Piece[] {
	const found: Piece[] = [];
	let at = 0;
	if (lines[0]?.trim() === "---") {
		const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
		for (let i = 1; i < end; i++) {
			if (FIELD.test(lines[i] ?? "")) {
				found.push({ kind: "field", start: i, end: i + 1 });
			}
		}
		at = Math.max(end + 1, 0);
	}
	let open: Piece | undefined;
	for (; at < lines.length; at++) {
		const line = lines[at] ?? "";
		const ticks = FENCE.exec(line)?.[1];
		if (ticks) {
			let end = at + 1;
			while (end < lines.length && !(FENCE.exec(lines[end] ?? "")?.[1]?.startsWith(ticks) && /^[ \t>]*[`~]+\s*$/.test(lines[end] ?? ""))) {
				end++;
			}
			found.push({ kind: "code", start: at + 1, end });
			at = end;
			open = undefined;
		} else if (!line.replaceAll(">", "").trim()) {
			open = undefined;
		} else if (ALONE.test(line) || ALERT.test(line)) {
			found.push({ kind: "text", start: at, end: at + 1 });
			open = undefined;
		} else if (!open || ITEM.test(line)) {
			open = { kind: "text", start: at, end: at + 1 };
			found.push(open);
		} else {
			open.end = at + 1;
		}
	}
	return found;
}

/** Of two texts that are the same, a click on a heading means the heading. */
function bonus({ kind }: Piece, [first = ""]: string[], tag: string): number {
	const isHeading = /^[ \t>]*#/.test(first);
	const fits = tag === "h1" ? kind === "field" || isHeading : /^h[2-6]$/.test(tag) ? isHeading : tag === "li" ? ITEM.test(first) : tag === "tr" ? /^\s*\|/.test(first) : !isHeading;
	return fits ? 0.1 : 0;
}

/** Roughly what a reader sees of some Markdown. */
function plain(markdown: string): string {
	return markdown
		.replaceAll(/(?<!`)(`+)(?!`)[^\n]*?(?<!`)\1(?!`)/g, (code) => code.replace(/[<>[\](){}]/g, " "))
		.replaceAll(/<!--[\s\S]*?-->/g, "")
		.replaceAll(/\]\(<[^>]*>\)/g, "]")
		.replaceAll(/^[ \t>]*\[!\w+\]/gm, " ")
		.replaceAll(/!\[[^\]]*\]\([^)]*\)/g, "")
		.replaceAll(/\]\([^)]*\)/g, "]")
		.replaceAll(/\]\[[^\]]*\]/g, "]")
		.replaceAll(/\[\^[^\]]+\]/g, "")
		.replaceAll(/:var\[[^\]]*\]/g, " ")
		.replaceAll(/^[ \t>]*:{2,}[ \t]*[\w-]+/gm, " ")
		.replaceAll(/:[a-z][\w-]*\[/g, "[")
		.replaceAll(/[ \t]\{#[^}]*\}/g, "")
		.replaceAll(/(?<=[\]`\w])\{[^}]*\}/g, "")
		.replaceAll(/<\/?[A-Za-z][^>]*>/g, " ");
}

function words(text: string): string[] {
	return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** From 0 for texts without a word in common to 1 for the same words. */
function likeness(a: string[], b: string[]): number {
	if (a.length === 0 || b.length === 0) {
		return 0;
	}
	const left = new Map<string, number>();
	for (const word of a) {
		left.set(word, (left.get(word) ?? 0) + 1);
	}
	let shared = 0;
	for (const word of b) {
		const count = left.get(word) ?? 0;
		if (count > 0) {
			left.set(word, count - 1);
			shared++;
		}
	}
	return (2 * shared) / (a.length + b.length);
}

function fieldValue(line: string): string {
	const value = FIELD.exec(line)?.[2]?.trim() ?? "";
	try {
		return String(Bun.YAML.parse(value) ?? "");
	} catch {
		return value;
	}
}

export function yamlText(text: string): string {
	const isPlain = /^[\p{L}\d][^#:"']*$/u.test(text) && !/^(?:true|false|null|yes|no|on|off|~|[\d.,_-]+)$/i.test(text);
	return isPlain ? text : JSON.stringify(text);
}

function isInFrontmatter(lines: string[], at: number): boolean {
	return lines[0]?.trim() === "---" && at < lines.findIndex((line, i) => i > 0 && line.trim() === "---");
}
