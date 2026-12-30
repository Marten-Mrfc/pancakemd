import { readFileSync, writeFileSync } from "node:fs";
import { extname, relative, sep } from "node:path";
import type { ResolvedConfig } from "../config";
import { diagnosticPath, wholeText } from "../diagnostics";
import type { Diagnostic, Edit } from "../types";

/** What was changed for one problem. */
export interface Repair {
	/** Absolute path. */
	file: string;
	line: number;
	edits: Edit[];
}

/** Lines of a notebook are not the lines of its file. */
const NOT_TEXT = new Set([".ipynb"]);

/** Repairs what has one clear answer, in files of the site only. A problem is repaired completely or not at all. */
export function repair(problems: Diagnostic[], config: ResolvedConfig): Repair[] {
	const done: Repair[] = [];
	const byFile = Map.groupBy(problems.filter(({ fix, file }) => fix && file), ({ file }) => diagnosticPath(file as string, config.content));
	for (const [file, found] of byFile) {
		if (!isOwn(file, config)) {
			continue;
		}
		const before = readText(file);
		if (before === undefined) {
			continue;
		}
		let lines = before.split("\n");
		const seen = new Set<string>();
		for (const problem of found) {
			const key = JSON.stringify([problem.line, problem.fix]);
			const changed = seen.has(key) ? undefined : withEdits(lines, problem);
			seen.add(key);
			if (changed) {
				lines = changed.lines;
				done.push({ file, line: changed.line, edits: problem.fix as Edit[] });
			}
		}
		const after = lines.join("\n");
		if (after !== before) {
			writeFileSync(file, after);
		}
	}
	return done;
}

function isOwn(file: string, { root, content }: ResolvedConfig): boolean {
	const isInside = [root, content].some((folder) => file.startsWith(folder + sep));
	return isInside && !NOT_TEXT.has(extname(file)) && !relative(root, file).split(sep).includes("node_modules");
}

/** Undefined for a file in another encoding, which writing it back would damage. */
function readText(file: string): string | undefined {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
	} catch {
		return undefined;
	}
}

function withEdits(before: string[], { code, line: place, fix = [] }: Diagnostic): { lines: string[]; line: number } | undefined {
	const lines = [...before];
	let first: number | undefined;
	for (const { line = place, find, replace } of fix) {
		const places = placesOf(code, lines, line, find);
		const hits = places.filter((index) => wholeText(find).test(lines[index] ?? ""));
		if (hits.length === 0) {
			return undefined;
		}
		for (const index of hits) {
			lines[index] = (lines[index] as string).replace(wholeText(find, "g"), () => replace);
		}
		if (find.startsWith("<")) {
			closeWith(lines, hits[0] as number, find.slice(1), replace.slice(1));
		}
		first ??= (hits[0] as number) + 1;
	}
	return first === undefined ? undefined : { lines, line: first };
}

function placesOf(code: string, lines: string[], line: number | undefined, find: string): number[] {
	if (code.startsWith("link/")) {
		return inParagraph(lines, line);
	}
	// The other headings that move along stand further on, and the engine does not tell where.
	return line && !code.startsWith("heading/") ? [line - 1] : onlyPlace(lines, find);
}

/** The engine gives a link the line where its paragraph starts, and none in frontmatter. */
function inParagraph(lines: string[], line: number | undefined): number[] {
	if (!line) {
		return outsideCode(lines);
	}
	const end = lines.findIndex((text, index) => index >= line && text.trim() === "");
	return Array.from({ length: (end < 0 ? lines.length : end) - line + 1 }, (_, i) => line - 1 + i);
}

function onlyPlace(lines: string[], text: string): number[] {
	const found = outsideCode(lines).filter((index) => wholeText(text).test(lines[index] as string));
	return found.length === 1 ? found : [];
}

/** Gives the closing tag that belongs to a renamed opening tag the same name. */
function closeWith(lines: string[], start: number, from: string, to: string): void {
	const closing = new RegExp(`</${RegExp.escape(from)}(?=\\s*>)`);
	const index = outsideCode(lines).find((index) => index >= start && closing.test(lines[index] as string));
	if (index !== undefined) {
		lines[index] = (lines[index] as string).replace(closing, () => `</${to}`);
	}
}

/** Indexes of the lines that are not in a code block. */
function outsideCode(lines: string[]): number[] {
	let fence: string | undefined;
	return lines.flatMap((line, index) => {
		const mark = /^\s*(?:>\s*)*(`{3,}|~{3,})/.exec(line)?.[1];
		if (fence) {
			if (mark?.startsWith(fence) && /^[\s>]*[`~]+\s*$/.test(line)) {
				fence = undefined;
			}
			return [];
		}
		fence = mark;
		return mark ? [] : [index];
	});
}
