/** A code block that `pancakemd test` runs, with what the page says that it gives. */
export interface RunBlock {
	lang: string;
	/** The line of the fence, counted from 1. */
	line: number;
	code: string[];
	title?: string;
	/** A file that the code comes from, as written. */
	file?: string;
	/** The code on the page is a mistake, and has to fail. */
	fails: boolean;
	/** What `:::output` below the block holds. */
	output?: Expected;
}

export interface Expected {
	lang: string;
	lines: string[];
	/** The first line of the text, counted from 1. */
	line: number;
	/** What stands before each line, in a list or a quote. */
	indent: string;
	/** A file that the text comes from, as written. */
	file?: string;
	/** There is no code block yet, so the output brings its own. */
	isEmpty?: boolean;
}

export interface Fence {
	indent: string;
	lang: string;
	options: string;
	/** Position of the first line inside, and of the line that closes it. */
	start: number;
	end: number;
}

const FENCE = /^([ \t>]*)(`{3,}|~{3,})[ \t]*([^\s`{]*)(.*)$/;
/** Another name is only a title. */
const IS_PATH = /^\.{0,2}\//;
const OUTPUT = /^[ \t>]*(:{3,})[ \t]*output\b/i;
const RUN = /(?:^|\s)run(?:=(?:"([^"]*)"|'([^']*)'|\{?([^\s}]*)\}?))?(?=\s|$)/;

/** The blocks with `run` behind their language, in the order of the page. */
export function runBlocks(source: string): RunBlock[] {
	const lines = source.split(/\r?\n/);
	return fences(lines, 0, lines.length).flatMap((fence): RunBlock[] => {
		const run = RUN.exec(withoutTexts(fence.options));
		const value = run && (run[1] ?? run[2] ?? run[3]);
		if (!run || value === "false") {
			return [];
		}
		const { lang, start, options } = fence;
		const file = option(options, "file");
		return [
			{
				lang: lang.toLowerCase(),
				line: start,
				code: inside(lines, fence),
				title: option(options, "title") ?? option(options, "filename") ?? (IS_PATH.test(file ?? "") ? undefined : file),
				file: IS_PATH.test(file ?? "") ? file : undefined,
				fails: value === "fails",
				output: outputBelow(lines, fence.end + 1),
			},
		];
	});
}

export function fences(lines: string[], from: number, to: number): Fence[] {
	const found: Fence[] = [];
	for (let i = from; i < to; i++) {
		const [, indent = "", ticks = "", lang = "", options = ""] = FENCE.exec(lines[i] ?? "") ?? [];
		if (!ticks || (ticks.startsWith("`") && options.includes("`"))) {
			continue;
		}
		const isEnd = (line: string) => {
			const text = line.replace(/^[ \t>]+/, "").trimEnd();
			return text.length >= ticks.length && text === (ticks[0] as string).repeat(text.length);
		};
		let end = i + 1;
		while (end < to && !isEnd(lines[end] ?? "")) {
			end++;
		}
		found.push({ indent, lang, options, start: i + 1, end });
		i = end;
	}
	return found;
}

/** A quoted text can have the word "run" in it, and stays in only as the value of `run` itself. */
const withoutTexts = (options: string) => options.replaceAll(/(?<!\brun=)(?:"[^"]*"|'[^']*')/g, '""');

function option(options: string, name: string): string | undefined {
	const [, double, single] = new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`).exec(options) ?? [];
	return double ?? single;
}

export function inside(lines: string[], { indent, start, end }: Fence): string[] {
	return lines.slice(start, end).map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart()));
}

/** Only text can be compared, so a picture or a table in `:::output` is left alone. */
function outputBelow(lines: string[], from: number): Expected | undefined {
	let at = from;
	while (at < lines.length && !(lines[at] ?? "").replaceAll(">", "").trim()) {
		at++;
	}
	const colons = OUTPUT.exec(lines[at] ?? "")?.[1];
	if (!colons) {
		return undefined;
	}
	const length = lines.slice(at + 1).findIndex((line) => line.replace(/^[ \t>]+/, "").trimEnd() === colons);
	const end = length < 0 ? lines.length : at + 1 + length;
	const [fence] = fences(lines, at + 1, end);
	return fence ? { lang: fence.lang.toLowerCase(), lines: inside(lines, fence), line: fence.start + 1, indent: fence.indent, file: option(fence.options, "file") } : plainOutput(lines, at, end);
}

/** Text without a code block around it, or nothing yet. Something that starts with these signs is no text. */
function plainOutput(lines: string[], at: number, end: number): Expected | undefined {
	const indent = /^[ \t>]*/.exec(lines[at] ?? "")?.[0] ?? "";
	const text = inside(lines, { indent, lang: "", options: "", start: at + 1, end });
	const isEmpty = !text.some((line) => line.trim());
	return text.some((line) => /^\s*[!|<:]/.test(line)) ? undefined : { lang: "", lines: text, line: at + 2, indent, isEmpty };
}

export interface Command {
	text: string;
	/** What the page shows below the command. */
	shown: string[];
	/** Position in the code of the first line below the command. */
	at: number;
}

const CUT = /^\s*(?:\/\/|#|--|;|%)\s*---cut---\s*$/;

/** The commands of a terminal session, whose lines start with `$`. Lines above the cut come first, as `setup`. */
export function session(code: string[]): { setup: string[]; commands: Command[] } | undefined {
	const cut = code.findIndex((line) => CUT.test(line)) + 1;
	if (!code.slice(cut).some((line) => /^\$ /.test(line))) {
		return undefined;
	}
	const commands: Command[] = [];
	for (let i = cut; i < code.length; i++) {
		const line = code[i] ?? "";
		if (!line.startsWith("$ ")) {
			commands.at(-1)?.shown.push(line);
			continue;
		}
		let text = line.slice(2);
		while (text.endsWith("\\") && i + 1 < code.length) {
			text += `\n${(code[++i] ?? "").replace(/^> /, "")}`;
		}
		commands.push({ text, shown: [], at: i + 1 });
	}
	return { setup: code.slice(0, cut), commands };
}

/** Whether a program printed what the page shows. `...` stands for any text, and on a line of its own for any lines. */
export function isSame(shown: string[], printed: string[]): boolean {
	const pattern = trimmed(shown);
	const lines = trimmed(printed);
	let [at, line] = [0, 0];
	/** Where to go on when the lines after the last dots turn out to be further down. */
	let again: [at: number, line: number] | undefined;
	while (line < lines.length) {
		const wanted = pattern[at];
		if (wanted !== undefined && ANY_LINES.test(wanted)) {
			again = [++at, line];
		} else if (wanted !== undefined && isLike(wanted, lines[line] ?? "")) {
			at++;
			line++;
		} else if (again) {
			again[1]++;
			[at, line] = again;
		} else {
			return false;
		}
	}
	return pattern.slice(at).every((rest) => ANY_LINES.test(rest));
}

const ANY_LINES = /^\s*(?:\.\.\.|…)\s*$/;

function isLike(wanted: string, line: string): boolean {
	const [first = "", ...parts] = wanted.split(/\.\.\.|…/);
	const last = parts.pop();
	if (last === undefined) {
		return wanted === line;
	}
	const end = line.length - last.length;
	let at = first.length;
	for (const part of parts) {
		const found = line.indexOf(part, at);
		if (found < 0) {
			return false;
		}
		at = found + part.length;
	}
	return line.startsWith(first) && line.endsWith(last) && at <= end;
}

/** Without spaces at the end of lines and without empty lines around the text, which nobody sees. */
export function trimmed(lines: string[]): string[] {
	const text = lines.map((line) => line.trimEnd());
	const first = text.findIndex(Boolean);
	return first < 0 ? [] : text.slice(first, text.findLastIndex(Boolean) + 1);
}
