import { CODE } from "./package-dir";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { JSX_PRAGMA } from "./jsx-pragma";
import { withRename } from "./renames";
import type { Diagnostic } from "./types";

export type { Diagnostic } from "./types";

/** Stops a command, with everything the user has to fix. */
export class ProblemError extends Error {
	constructor(readonly diagnostics: Diagnostic[]) {
		super(diagnostics.map(diagnosticText).join("\n"));
		this.name = "ProblemError";
	}
}

export interface Excerpt {
	/** Absolute path. */
	file: string;
	line: number;
	column?: number;
	/** The lines around the problem, numbered from `start`. */
	lines: string[];
	start: number;
}

const FRAME = /(?:\(|at )((?:\/|[A-Za-z]:[\\/])[^()]*?):(\d+):(\d+)\)?\s*$/;

/** One line, such as "docs/setup.md:12: unknown component. Did you mean <Tabs>?" */
export function diagnosticText({ file, line, message, hint }: Diagnostic): string {
	const place = [file, line].filter((part) => part !== undefined).join(":");
	return `${place ? `${place}: ` : ""}${message}${hint ? `. ${hint}` : ""}`;
}

/** Turns anything thrown by user code into a problem with a place, from Bun's build messages or the stack. */
export function errorDiagnostic(error: unknown, code: string, prefix = ""): Diagnostic {
	const cause = firstCause(error);
	const message = `${prefix}${messageOf(cause)}`;
	const position = (cause as { position?: { file: string; line: number; column: number } | null } | null)?.position;
	if (position?.file) {
		return { level: "error", code, message, ...sourcePosition(position.file, position.line, position.column) };
	}
	const frame = cause instanceof Error ? userFrame(cause.stack ?? "") : undefined;
	return { level: "error", code, message, ...frame };
}

export function uniqueDiagnostics(list: Diagnostic[]): Diagnostic[] {
	const seen = new Map(list.map((item) => [`${item.level}|${item.file}|${item.line}|${item.column}|${item.message}`, item]));
	return [...seen.values()].map(withRename);
}

/** The same order whichever pages were made first. Problems of one line stay in the order of the component. */
export function inOrder(list: Diagnostic[]): Diagnostic[] {
	const byText = (a = "", b = "") => (a < b ? -1 : Number(a > b));
	return uniqueDiagnostics(list).sort((a, b) => byText(a.file, b.file) || (a.line ?? 0) - (b.line ?? 0));
}

export function diagnosticPath(file: string, contentDir: string): string {
	return resolve(contentDir, file);
}

/** Fills in the line of a problem when the text it is about stands on exactly one line. */
export function located(diagnostic: Diagnostic, contentDir: string): Diagnostic {
	const { file, line, near } = diagnostic;
	if (!file || (line ? diagnostic.column : !near)) {
		return diagnostic;
	}
	const lines = readLines(diagnosticPath(file, contentDir));
	if (line) {
		const text = wrongText(diagnostic);
		const at = text ? (lines[line - 1] ?? "").search(wholeText(text)) : -1;
		return at < 0 ? diagnostic : { ...diagnostic, column: at + 1 };
	}
	if (!near) {
		return diagnostic;
	}
	let found = matching(lines, near);
	const quoted = /"([^"]+)"/.exec(diagnostic.message)?.[1];
	if (found.length > 1 && quoted) {
		found = found.filter((index) => lines[index]?.includes(quoted));
	}
	const [index] = found;
	if (index === undefined || found.length > 1) {
		return diagnostic;
	}
	return { ...diagnostic, line: index + 1, column: positionOf(near, lines[index] ?? "") + 1 };
}

export function excerpt({ file, line, column }: Diagnostic, contentDir: string, around = 2): Excerpt | undefined {
	if (!file || !line) {
		return undefined;
	}
	const path = diagnosticPath(file, contentDir);
	const lines = readLines(path);
	if (line > lines.length) {
		return undefined;
	}
	const start = Math.max(1, line - around);
	return { file: path, line, column, start, lines: lines.slice(start - 1, line + around) };
}

/** A text that is not a part of a longer name or path. */
export function wholeText(text: string, flags = ""): RegExp {
	return new RegExp(`(?<![\\w./#?%-])${RegExp.escape(text)}(?![\\w/#?%-]|\\.\\w)`, flags);
}

/** What to point at in a line: the text that a repair replaces, or the link that the message names. */
function wrongText({ code, message, fix }: Diagnostic): string | undefined {
	if (fix?.length === 1) {
		return fix[0]?.find;
	}
	return code.startsWith("link/") ? /^(?:links to )?(\S+?),? (?:which|but|does)\b/.exec(message)?.[1] : undefined;
}

function matching(lines: string[], text: string): number[] {
	return lines.flatMap((line, index) => (positionOf(text, line) >= 0 ? [index] : []));
}

/** Where a text starts, as a whole word: "port" is not in "export". */
function positionOf(text: string, line: string): number {
	for (let at = line.indexOf(text); at >= 0; at = line.indexOf(text, at + 1)) {
		if (!/\w\w/.test(line.slice(Math.max(0, at - 1), at + 1)) && !/\w\w/.test(line.slice(at + text.length - 1, at + text.length + 1))) {
			return at;
		}
	}
	return -1;
}

function readLines(path: string): string[] {
	return existsSync(path) ? readFileSync(path, "utf8").split(/\r?\n/) : [];
}

/** Without the text that the JSX plugin puts before the first line. */
function sourcePosition(file: string, line: number, column: number): Pick<Diagnostic, "file" | "line" | "column"> {
	const added = line === 1 && /\.[jt]sx$/.test(file) && column > JSX_PRAGMA.length ? JSX_PRAGMA.length : 0;
	return { file, line, column: column - added };
}

function firstCause(error: unknown): unknown {
	const nested = error instanceof AggregateError ? error.errors[0] : undefined;
	return nested ? firstCause(nested) : error;
}

function messageOf(error: unknown): string {
	const message = (error as { message?: unknown } | null)?.message;
	return typeof message === "string" && message ? message : String(error);
}

function userFrame(stack: string): Pick<Diagnostic, "file" | "line" | "column"> | undefined {
	for (const text of stack.split("\n")) {
		const match = FRAME.exec(text);
		if (match?.[1] && !match[1].startsWith(join(CODE, "/"))) {
			return sourcePosition(match[1], Number(match[2]), Number(match[3]));
		}
	}
	return undefined;
}
