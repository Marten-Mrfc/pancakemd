import { color } from "../log";
import { atOnce, hideCursor, showCursor } from "../terminal";

export interface Choice<T> {
	name: string;
	note: string;
	value: T;
}

/** Somebody pressed Escape or Ctrl+C at a question. */
export class CancelledError extends Error {
	override readonly name = "CancelledError";
}

/** Escape at a question that has one before it. */
export const BACK = Symbol("back");

const UP = new Set(["\x1b[A", "\x1bOA", "k"]);
const DOWN = new Set(["\x1b[B", "\x1bOB", "j", "\t"]);
export const ENTER = new Set(["\r", "\n"]);
export const ESCAPE = "\x1b";
const CANCEL = new Set(["\x03", "\x04", "\x1b"]);

/** Pasted text and quick keys come in one piece. An arrow is a few characters. */
const KEYS = /\x1b[[O][\d;]*[A-Za-z~]|./gsu;

/** Gives each key to `press` until that returns an answer. With `isBack`, `press` gets Escape too. */
export async function read<T>(press: (key: string) => T | undefined, isBack = false): Promise<T> {
	const input = process.stdin;
	input.setRawMode(true);
	input.resume();
	try {
		return await new Promise((resolve, reject) => {
			const onData = (data: Buffer | string) => {
				for (const key of String(data).match(KEYS) ?? []) {
					if (CANCEL.has(key) && !(isBack && key === ESCAPE)) {
						input.off("data", onData);
						reject(new CancelledError());
						return;
					}
					const answer = press(key);
					if (answer !== undefined) {
						input.off("data", onData);
						resolve(answer);
						return;
					}
				}
			};
			input.on("data", onData);
		});
	} finally {
		input.setRawMode(false);
		input.pause();
	}
}

export function draw(lines: string[], before: number): void {
	const up = before > 0 ? `\x1b[${before}A` : "";
	process.stdout.write(atOnce(`${up}\r\x1b[J${lines.join("\n")}\n`));
}

/** Takes away the last lines on the screen. */
export function erase(lines: number): void {
	process.stdout.write(atOnce(`\x1b[${lines}A\r\x1b[J`));
}

export const asked = (question: string) => `  ${color.accent("?")} ${color.bold(question)}`;
export const answered = (question: string, answer: string) => `  ${color.green("✓")} ${question} ${color.accent(answer)}`;

interface TextOptions {
	/** Says what the text leads to, while somebody types. */
	hint?: (text: string) => string;
}

/** A line of text. `check` says what is wrong with it. */
export async function askText(question: string, usual: string, check: (text: string) => string | undefined, options?: TextOptions): Promise<string>;
export async function askText(question: string, usual: string, check: (text: string) => string | undefined, options: TextOptions & { back: true }): Promise<string | typeof BACK>;
export async function askText(question: string, usual: string, check: (text: string) => string | undefined, { hint, back }: TextOptions & { back?: boolean } = {}): Promise<string | typeof BACK> {
	let text = "";
	let problem: string | undefined;
	let height = 0;
	const show = () => {
		const lines = [`${asked(question)} ${text}${color.dim(text ? "" : usual)}`, ...(problem ? [`    ${color.red(problem)}`] : hint ? [`    ${color.dim(hint(text.trim() || usual))}`] : [])];
		draw(lines, height);
		height = lines.length;
	};
	show();
	const answer = await read<string | typeof BACK>((key) => {
		if (key === ESCAPE) {
			return BACK;
		}
		if (ENTER.has(key)) {
			problem = check(text.trim() || usual);
			if (!problem) {
				return text.trim() || usual;
			}
		} else if (key === "\x7f" || key === "\b") {
			text = [...text].slice(0, -1).join("");
			problem = undefined;
		} else if (key >= " " && !key.startsWith("\x1b")) {
			text += key;
			problem = undefined;
		}
		show();
		return undefined;
	}, back);
	if (answer === BACK) {
		erase(height);
		return BACK;
	}
	draw([answered(question, answer)], height);
	return answer;
}

export async function askChoice<T>(question: string, choices: Choice<T>[]): Promise<T> {
	const width = Math.max(...choices.map(({ name }) => name.length));
	let at = 0;
	const show = (before: number) =>
		draw(
			[
				`${asked(question)} ${color.dim("arrows and Enter")}`,
				...choices.map(({ name, note }, i) => `    ${i === at ? color.accent(`› ${name.padEnd(width)}`) : `  ${name.padEnd(width)}`}  ${color.dim(note)}`),
			],
			before,
		);
	show(0);
	hideCursor();
	const chosen = await read((key) => {
		if (ENTER.has(key)) {
			return choices[at];
		}
		const step = UP.has(key) ? -1 : DOWN.has(key) ? 1 : 0;
		at = (at + step + choices.length) % choices.length;
		show(choices.length + 1);
		return undefined;
	}).finally(showCursor);
	draw([answered(question, chosen.name)], choices.length + 1);
	return chosen.value;
}

const COMMAND = "cd ";

/** Enter means yes. So do the next steps themselves, pasted together with the command that asks: the `n` in `cd notes` is no answer. */
export async function askYes(question: string): Promise<boolean> {
	draw([`${asked(question)} ${color.dim("Y/n")}`], 0);
	let typed = "";
	const answer = await read((key) => {
		if (ENTER.has(key)) {
			return true;
		}
		typed += key;
		if (typed.startsWith(COMMAND) || COMMAND.startsWith(typed)) {
			return undefined;
		}
		return /y/i.test(key) ? true : /n/i.test(key) ? false : undefined;
	});
	draw([answered(question, answer ? "yes" : "no")], 1);
	return answer;
}
