import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ResolvedConfig } from "../config";
import { wholeText } from "../diagnostics";
import type { LoadedEdition } from "../editions";
import type { Diagnostic, Page } from "../types";

const MARKDOWN = /\.(md|mdx|markdown)$/i;

/** Readers lose the thread in a sentence with more words. Guides for plain language ask for about 25. */
const LONGEST = 35;

/** Stands for a piece of code in a sentence: it counts as a word, and is part of none. */
const CODE = "\uE001";

/** Words that are right twice in a row, such as "that that" and the Dutch "die die". */
const TWICE = new Set(["that", "had", "is", "die", "dat", "der", "das", "sie", "nous", "vous", "se", "bye", "no", "very", "so"]);

const WORD = /[\p{L}\p{N}\uE001]/u;
const LETTER = /[\p{L}\p{N}_-]/u;

interface Rules {
	words: [find: RegExp, avoid: string, instead: string][];
	longest: number;
}

/** Words that the site does not want, sentences that are too long, and words that stand there twice. */
export function writingProblems(config: ResolvedConfig, editions: LoadedEdition[]): Diagnostic[] {
	const { words = {}, sentence = LONGEST } = config.writing;
	const rules: Rules = {
		words: Object.entries(words).map(([avoid, instead]) => [wholeText(avoid, "gi"), avoid, instead]),
		longest: sentence === false ? Number.POSITIVE_INFINITY : sentence,
	};
	return [...textFiles(editions)].flatMap(([path, file]) => textProblems(readFileSync(path, "utf8"), rules).map((problem) => ({ ...problem, file })));
}

/** Pages and the files that they include, each once, by path. */
export function textFiles(editions: LoadedEdition[]): Map<string, string> {
	const files = new Map<string, string>();
	for (const { engine, config, folder } of editions) {
		const pages = engine.pages().map((json) => JSON.parse(json) as Page);
		for (const { source } of pages.filter(({ origin, blog, fallback }) => !origin && !blog && !fallback)) {
			for (const file of [source, ...engine.usedFiles(source)].filter((name) => MARKDOWN.test(name))) {
				files.set(resolve(config.content, file), folder + file);
			}
		}
	}
	return files;
}

function textProblems(source: string, { words, longest }: Rules): Diagnostic[] {
	const lines = source.split(/\r?\n/);
	const { text, start } = prose(lines);
	const wrong = text.flatMap((line, index) => words.flatMap(([find, avoid, instead]) => unwanted(line, lines[index] ?? "", index + 1, find, avoid, instead)));
	return [...wrong, ...blocks(text, start).flatMap((block) => [...twice(block), ...long(block, longest)])];
}

function unwanted(line: string, written: string, number: number, find: RegExp, avoid: string, instead: string): Diagnostic[] {
	const hits = [...line.matchAll(find)].filter(({ 0: { length }, index }) => !LETTER.test(line[index - 1] ?? " ") && !LETTER.test(line[index + length] ?? " "));
	return hits.flatMap(({ 0: found, index }): Diagnostic[] => {
		const better = likeStart(found, instead);
		if (found === instead || (found === better && instead !== "")) {
			return [];
		}
		const places = (text: string) => [...text.matchAll(wholeText(found, "g"))].length;
		const isClear = instead !== "" && places(line) === places(written);
		return [
			{
				level: "warning",
				code: "writing/word",
				message: `"${found}" is a word to avoid`,
				line: number,
				column: index + 1,
				hint: instead ? `Write "${better}"` : `Leave it out, or say it in another way`,
				fix: isClear ? [{ find: found, replace: better }] : undefined,
			},
		];
	});
}

/** "Utilize" becomes "Use", and "Github" becomes "GitHub". */
function likeStart(found: string, instead: string): string {
	const [first = ""] = found;
	const isCapital = first !== first.toLowerCase() && instead === instead.toLowerCase();
	return isCapital ? instead.charAt(0).toUpperCase() + instead.slice(1) : instead;
}

/** Text that reads on, with where each line of it starts. */
interface Block {
	text: string;
	lines: { at: number; number: number }[];
}

function blocks(text: string[], start: number): Block[] {
	const found: Block[] = [];
	let open: Block | undefined;
	text.forEach((line, index) => {
		const isText = index >= start && WORD.test(line) && !/^\s*(#{1,6}\s|\||:::)/.test(line);
		const isNew = /^[\s>]*([-*+]|\d+[.)])\s/.test(line);
		if (!isText) {
			open = undefined;
			return;
		}
		if (!open || isNew) {
			open = { text: "", lines: [] };
			found.push(open);
		}
		open.lines.push({ at: open.text.length, number: index + 1 });
		open.text += `${line.replace(/^[\s>]*(?:[-*+]|\d+[.)])?\s/, (mark) => " ".repeat(mark.length))}\n`;
	});
	return found;
}

function twice(block: Block): Diagnostic[] {
	return [...block.text.matchAll(/(?<![\p{L}\p{N}_'’.-])(\p{L}\p{Ll}+)(?=\s+(\p{Ll}+)(?![\p{L}\p{N}_'’-]))/gu)]
		.filter(([, word = "", next]) => word.toLowerCase() === next && !TWICE.has(next))
		.map(({ 2: word, index }) => ({ level: "warning", code: "writing/twice", message: `"${word}" stands here twice`, ...placeIn(block, index), hint: "Take one away" }));
}

function long(block: Block, longest: number): Diagnostic[] {
	let at = 0;
	return block.text.split(/(?<=[.!?…]["'”’)\]*_]*\s)|(?<=[。！？])/u).flatMap((sentence): Diagnostic[] => {
		const start = at + Math.max(0, sentence.search(/\S/));
		at += sentence.length;
		const words = sentence.split(/\s+/).filter((word) => WORD.test(word));
		const count = words.length;
		const isListOfCode = words.filter((word) => word.includes(CODE)).length > count / 2;
		if (count <= longest || isListOfCode) {
			return [];
		}
		const place = placeIn(block, start);
		return [{ level: "warning", code: "writing/long-sentence", message: `this sentence has ${count} words`, ...place, hint: `Make two of it. Up to ${longest} words is fine here` }];
	});
}

function placeIn({ lines }: Block, at: number): { line: number; column: number } {
	const line = lines.findLast((candidate) => candidate.at <= at) ?? { at: 0, number: 1 };
	return { line: line.number, column: at - line.at + 1 };
}

/** The lines with only what people read. The rest becomes spaces, so that every word keeps its place. */
function prose(lines: string[]): { text: string[]; start: number } {
	const end = lines[0]?.trim() === "---" ? lines.findIndex((line, index) => index > 0 && line.trim() === "---") : -1;
	const start = end + 1;
	const before = lines.slice(0, start).map((line) => (/^(title|description):/.test(line) ? line.replace(/^\w+:/, blank) : blank(line)));
	const text = withoutMarkup(withoutFences(lines.slice(start)).join("\n")).split("\n");
	return { text: [...before, ...text], start };
}

function withoutFences(lines: string[]): string[] {
	let fence: string | undefined;
	return lines.map((line) => {
		const mark = /^[\s>]*(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,}|\$\$(?!.*\$\$))/.exec(line)?.[1];
		if (fence) {
			if ((mark?.startsWith(fence) && /^[\s>]*[`~]+\s*$/.test(line)) || (fence === "$$" && line.includes("$$"))) {
				fence = undefined;
			}
			return blank(line);
		}
		fence = mark;
		return mark ? blank(line) : line;
	});
}

function withoutMarkup(text: string): string {
	return text
		.replace(/<!--[\s\S]*?-->/g, blank)
		.replace(/(?<!`)(`+)(?!`)([^\n]|\n(?!\s*\n))*?(?<!`)\1(?!`)/g, code)
		.replace(/\$\$.*?\$\$|(?<![\\$\w])\$(?!\s)[^$\n]+?(?<!\s)\$(?![\d\w])/g, code)
		.replace(/<(https?:|mailto:)[^>\s]*>/g, code)
		.replace(/<\/?[A-Za-z][^<>]*>/g, blank)
		.replace(/\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)|\]\[[^\]\n]*\]/g, blank)
		.replace(/^[ \t]*\[[^\]\n]+\]:[ \t].*$/gm, blank)
		.replace(/^[ \t]*>[ \t]*\[!\w+\]/gm, blank)
		.replace(/^[ \t>]*:{3,}[\w-]*/gm, (mark) => ":::".padEnd(mark.length))
		.replace(/(?<![\w:]):(?:icon|var|cmd|kbd|color)\[[^\]\n]*\]/g, code)
		.replace(/(?<![\w:]):[\w-]+(?=\[)/g, blank)
		.replace(/\{[^{}\n]*\}/g, blank)
		.replace(/https?:\/\/\S+/g, code);
}

function blank(text: string): string {
	return text.replace(/[^\n]/g, " ");
}

/** One word in the middle of spaces. */
function code(text: string): string {
	return CODE + blank(text.slice(1));
}
