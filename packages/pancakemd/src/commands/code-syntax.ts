import { readFileSync } from "node:fs";
import type { LoadedEdition } from "../editions";
import type { Diagnostic } from "../types";
import { fences, inside } from "./test-blocks";
import { textFiles } from "./writing";

/** A mistake in some code. `line` counts from 0. */
interface Mistake {
	line: number;
	message: string;
}

/** Code with something left out or to fill in, two versions in one block, or a template that makes the real file. */
const PARTIAL = /\.\.\.|…|\{\{|\{%|<%|^[+-] ?["{}[\]]|^(?:<{7}|={7}|>{7})|\[!code (?:--|\+\+)/m;
const TWO_VERSIONS = /(?:^|\s)(?:del|ins|add|remove|diff)\b/;

/**
 * JSON and YAML that no program can read, which readers find out after they copied it. Code in other languages is often
 * a part of a file, and a part says nothing about the whole.
 */
export function syntaxProblems(editions: LoadedEdition[]): Diagnostic[] {
	return [...textFiles(editions)].flatMap(([path, file]) => {
		const lines = readFileSync(path, "utf8").split(/\r?\n/);
		return fences(lines, 0, lines.length).flatMap((fence): Diagnostic[] => {
			const find = FINDERS[fence.lang.toLowerCase()];
			const code = find ? inside(lines, fence) : [];
			if (!find || PARTIAL.test(code.join("\n")) || TWO_VERSIONS.test(fence.options)) {
				return [];
			}
			const mistake = find(code.join("\n"));
			return mistake ? [{ level: "warning", code: "code/syntax", message: mistake.message, file, line: fence.start + 1 + mistake.line, hint: "A reader who copies this gets an error. Is it on purpose? Then give the block the language text" }] : [];
		});
	});
}

const FINDERS: Partial<Record<string, (code: string) => Mistake | undefined>> = { json: jsonMistake, jsonc: jsonMistake, yaml: yamlMistake, yml: yamlMistake };

/** The first line with which the text above it cannot be read any more. */
export function yamlMistake(code: string): Mistake | undefined {
	const reasonOf = (text: string) => {
		try {
			Bun.YAML.parse(text);
			return undefined;
		} catch (error) {
			return error instanceof Error ? error.message.replace(/^YAML Parse error: /, "") : String(error);
		}
	};
	const reason = reasonOf(code);
	if (reason === undefined) {
		return undefined;
	}
	const lines = code.split("\n");
	const line = lines.findIndex((_, at) => reasonOf(lines.slice(0, at + 1).join("\n")) !== undefined);
	return { line: Math.max(0, line), message: `this is not valid YAML: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` };
}

const SPACE = /(?:\s|\/\/.*|\/\*[\s\S]*?\*\/)*/y;
const HEAD = /^(?:\s*#.*\n)+/;
const TEXT = /"(?:[^"\\\n]|\\.)*"/y;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.])/y;
const WORD = /(?:true|false|null)\b/y;

class Wrong extends Error {
	constructor(
		readonly at: number,
		message: string,
	) {
		super(message);
	}
}

/** Something that stands for a value, such as `<id>` or `string`, so this is no JSON to copy. */
class Placeholder extends Error {}

/** Comments and a comma after the last value are fine, because many programs take those. */
export function jsonMistake(code: string): Mistake | undefined {
	let at = HEAD.exec(code)?.[0].length ?? 0;
	const take = (pattern: RegExp) => {
		pattern.lastIndex = at;
		const length = pattern.exec(code)?.[0].length ?? 0;
		at += length;
		return length > 0;
	};
	const text = () => {
		if (take(TEXT)) {
			return;
		}
		if (code[at] === '"') {
			throw new Wrong(at, "the closing quote of this text is missing");
		}
		throw code[at] === "'" ? new Wrong(at, "JSON needs double quotes") : new Placeholder();
	};
	const list = (end: string, item: () => void) => {
		const open = at++;
		const checkEnd = () => {
			if (at >= code.length) {
				throw new Wrong(open, `${code[open]} is never closed`);
			}
			if (code[at] !== end && /[\]}]/.test(code[at] ?? "")) {
				throw new Wrong(at, `${code[open]} is closed with ${code[at]}`);
			}
		};
		take(SPACE);
		while (code[at] !== end) {
			checkEnd();
			item();
			const last = at - 1;
			take(SPACE);
			if (code[at] === ",") {
				at++;
				take(SPACE);
			} else if (code[at] !== end) {
				checkEnd();
				throw new Wrong(last, `a comma is missing before ${/^\S{1,24}/.exec(code.slice(at))?.[0]}`);
			}
		}
		at++;
	};
	const pair = () => {
		if (/[\w$]/.test(code[at] ?? "")) {
			throw new Wrong(at, "a name in JSON needs double quotes");
		}
		text();
		take(SPACE);
		if (code[at] !== ":") {
			throw new Wrong(at, "a colon is missing after the name");
		}
		at++;
		take(SPACE);
		value();
	};
	const value = () => {
		if (code[at] === "{") {
			list("}", pair);
		} else if (code[at] === "[") {
			list("]", value);
		} else if (!take(NUMBER) && !take(WORD)) {
			text();
		}
	};
	take(SPACE);
	if (code[at] !== "{" && code[at] !== "[") {
		return undefined;
	}
	try {
		value();
		take(SPACE);
		if (code[at] === "}" || code[at] === "]") {
			throw new Wrong(at, `this ${code[at]} closes nothing`);
		}
		return undefined;
	} catch (error) {
		return error instanceof Wrong ? { line: code.slice(0, error.at).split("\n").length - 1, message: `this is not valid JSON: ${error.message}` } : undefined;
	}
}
