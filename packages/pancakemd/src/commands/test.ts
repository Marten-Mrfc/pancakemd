import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, relative } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { diagnosticPath } from "../diagnostics";
import { editionEngine, loadEdition, openEditions } from "../editions";
import { fileLink } from "../file-link";
import { banner, color, duration, info, pathText, plural, success, wrap } from "../log";
import { displayPath, slashes } from "../paths";
import type { Diagnostic, Page } from "../types";
import { annotation, chosen } from "./check";
import { type RunBlock, isSame, runBlocks, session, trimmed } from "./test-blocks";
import { type Result, type Runner, runBlock, stop as stopPrograms, writtenFile } from "./test-run";

export interface TestOptions {
	/** Writes what the code gives in the pages, where it differs. */
	update?: boolean;
	/** Files and folders to run, from the current folder or from the content folder. */
	only?: string[];
	/** Seconds that one block may take. */
	timeout?: number;
	quiet?: boolean;
	/** Without the name of the command above it, for `pancakemd dev`. */
	inside?: boolean;
}

export interface TestReport {
	blocks: number;
	pages: number;
	updated: number;
	problems: Diagnostic[];
}

/** New text for some lines of a file. */
interface Change {
	file: string;
	/** The first line to replace, counted from 1. */
	line: number;
	count: number;
	lines: string[];
}

interface Finding {
	block: RunBlock;
	problem: string;
	/** What the page shows and what the code gave, when those differ. */
	difference?: { shown: string[]; printed: string[] };
	details: string[];
	changes: Change[];
}

const SECONDS = 30;
const FOLDER = ".pancakemd-test-";
const MARKDOWN = /\.(?:mdx?|markdown|[qr]md)$/i;
/** Lines of a mistake or a difference to show. */
const MOST = 14;

/** Runs the code blocks with `run` and compares what they print with the page. */
export async function test(root: string, options: TestOptions = {}): Promise<TestReport> {
	const started = performance.now();
	if (!options.quiet && !options.inside) {
		banner("test", root);
	}
	const config = await loadConfig(root);
	const isAsked = chosen(options.only, config);
	const pages = writtenFiles(config)
		.filter(isAsked)
		.map((file) => ({ file: diagnosticPath(file, config.content), blocks: runBlocks(readFileSync(diagnosticPath(file, config.content), "utf8")) }))
		.filter(({ blocks }) => blocks.length > 0);
	const count = pages.reduce((sum, { blocks }) => sum + blocks.length, 0);
	const found: { file: string; findings: Finding[] }[] = [];
	if (pages.length > 0) {
		const work = mkdtempSync(join(config.root, FOLDER));
		const clean = () => {
			stopPrograms();
			rmSync(work, { recursive: true, force: true });
		};
		process.once("exit", clean);
		const stop = () => process.exit(130);
		process.once("SIGINT", stop);
		try {
			const queue = pages.entries();
			const next = async () => {
				for (const [index, { file, blocks }] of queue) {
					found[index] = { file, findings: await testPage(file, blocks, join(work, String(index)), config, options) };
				}
			};
			await Promise.all(Array.from({ length: Math.min(availableParallelism(), pages.length) }, next));
		} finally {
			clean();
			process.off("exit", clean);
			process.off("SIGINT", stop);
		}
	}
	const changes = options.update ? found.flatMap(({ findings }) => findings.flatMap((finding) => finding.changes)) : [];
	write(changes);
	const left = found.map(({ file, findings }) => ({ file, findings: findings.filter((finding) => !options.update || finding.changes.length === 0) }));
	const problems = left.flatMap(({ file, findings }) => findings.map((finding) => diagnostic(file, finding)));
	if (!options.quiet) {
		left.forEach(({ file, findings }) => findings.forEach((finding) => print(file, finding)));
		const time = duration(performance.now() - started);
		const what = `${plural(count, "code block")} on ${plural(pages.length, "page")}`;
		if (count === 0) {
			info(`No code block has ${color.bold("run")} behind its language, so there is nothing to run\n`);
		} else if (problems.length > 0) {
			console.log(`  ${color.red("✗")} Ran ${what} in ${time}: ${color.bold(`${problems.length} went wrong`)}`);
			const canUpdate = !options.update && found.some(({ findings }) => findings.some((finding) => finding.changes.length > 0));
			console.log(canUpdate ? `    Is the new output right? ${color.accent("pancakemd test --update")} writes it in your pages\n` : "");
		} else {
			success(`Ran ${what} in ${time}${changes.length > 0 ? `, and wrote new output in ${plural(new Set(changes.map(({ file }) => file)).size, "file")}` : ""}\n`);
		}
		if (process.env.GITHUB_ACTIONS) {
			problems.forEach((problem) => console.log(annotation({ ...problem, file: slashes(relative(process.cwd(), problem.file ?? "")) })));
		}
	}
	return { blocks: count, pages: pages.length, updated: changes.length, problems };
}

/** Every file of Markdown that people wrote for the site, also those that pages take in, as paths from the content folder. */
function writtenFiles(config: ResolvedConfig): string[] {
	const files = openEditions(config, false, config.problems)
		.filter(({ checkout }) => !checkout)
		.map((edition, index) => loadEdition(Object.assign(edition, { index }), editionEngine(edition, { images: false, drafts: true })))
		.flatMap(({ engine, folder }) => {
			const own = engine.pages().map((json) => JSON.parse(json) as Page).filter(({ origin, blog, fallback, source }) => !origin && !blog && !fallback && MARKDOWN.test(source));
			return own.flatMap(({ source }) => [source, ...engine.usedFiles(source).filter((file) => MARKDOWN.test(file))]).map((file) => folder + file);
		});
	return [...new Set(files)].sort();
}

/** Blocks of one page run after each other in the same folder, so that one can use what an earlier one made. */
async function testPage(file: string, blocks: RunBlock[], folder: string, config: ResolvedConfig, { timeout = SECONDS }: TestOptions): Promise<Finding[]> {
	mkdirSync(folder, { recursive: true });
	const started: number[] = [];
	const runner = { root: config.root, content: config.content, folder, started, own: config.code.run ?? {}, timeout: timeout * 1000, page: file };
	const findings: Finding[] = [];
	for (const [index, block] of blocks.entries()) {
		const result = await runBlock(block, index + 1, runner);
		findings.push(...judge(block, result, runner));
	}
	stopPrograms(started);
	return findings;
}

function judge(block: RunBlock, result: Result, { page: file, content }: Pick<Runner, "page" | "content">): Finding[] {
	if (result.failure) {
		const last = result.parts?.at(-1) ?? [];
		return [{ block, problem: result.failure, details: trimmed(result.details.length > 0 ? (result.parts ? last : result.details) : result.printed).slice(-MOST), changes: [] }];
	}
	const findings: Finding[] = [];
	const differs = (shown: string[], printed: string[], change: Change) => {
		if (!isSame(shown, printed)) {
			findings.push({ block, problem: "the output is not what the page shows", difference: { shown: trimmed(shown), printed: trimmed(printed) }, details: [], changes: [change] });
		}
	};
	const steps = result.parts && session(block.code);
	for (const [index, { shown, at }] of (steps?.commands ?? []).entries()) {
		const printed = result.parts?.[index] ?? [];
		if (trimmed(shown).length > 0) {
			differs(shown, printed, { file, line: block.line + 1 + at, count: shown.length, lines: trimmed(printed) });
		}
	}
	if (block.output) {
		const { file: source, lines, line, indent, isEmpty } = block.output;
		const printed = result.parts ? result.parts.flat() : result.printed;
		if (source === undefined) {
			const ticks = printed.some((text) => text.includes("```")) ? "````" : "```";
			const added = isEmpty ? [`${ticks}text`, ...trimmed(printed), ticks] : trimmed(printed);
			differs(lines, printed, { file, line, count: lines.length, lines: added.map((text) => (text ? indent + text : indent.trimEnd())) });
		} else if (!source.includes("#")) {
			const path = writtenFile(source, { page: file, content });
			const text = Bun.file(path).size > 0 ? readFileSync(path, "utf8").split(/\r?\n/) : [];
			differs(text, printed, { file: path, line: 1, count: text.length, lines: [...trimmed(printed), ""] });
		}
	}
	return findings;
}

/** From the last line to the first, so that the numbers of the others stay right. */
function write(changes: Change[]): void {
	for (const [file, list] of Map.groupBy(changes, (change) => change.file)) {
		const text = Bun.file(file).size > 0 ? readFileSync(file, "utf8") : "";
		const lines = text.split("\n").map((line) => line.replace(/\r$/, ""));
		for (const { line, count, lines: added } of list.sort((a, b) => b.line - a.line)) {
			lines.splice(line - 1, count, ...added);
		}
		writeFileSync(file, lines.join(text.includes("\r\n") ? "\r\n" : "\n"));
	}
}

function diagnostic(file: string, { block, problem, difference }: Finding): Diagnostic {
	const code = difference ? "code/output" : "code/failed";
	return { level: "error", code, message: problem, file, line: block.line };
}

function print(file: string, { block, problem, difference, details }: Finding): void {
	const place = fileLink(`${pathText(displayPath(file))}:${block.line}`, file, block.line);
	console.log(`  ${color.red("✗")} ${place}  ${color.dim(block.lang)}\n    ${wrap(problem, 4)}`);
	for (const line of details) {
		console.log(`    ${color.dim("│")} ${line}`);
	}
	if (difference) {
		const rows = compare(difference.shown, difference.printed);
		for (const [sign, line] of rows.slice(0, MOST * 2)) {
			const paint = sign === "-" ? color.red : sign === "+" ? color.green : color.dim;
			console.log(`    ${paint(`${sign} ${Bun.stripANSI(line)}`.trimEnd())}`);
		}
		if (rows.length > MOST * 2) {
			console.log(color.dim(`    … ${plural(rows.length - MOST * 2, "line")} more`));
		}
	}
	console.log("");
}

/** Longer output is compared up to here. */
const COMPARED = 2000;

/** The lines of both, with what is only on the page after "-" and what is only in the output after "+". */
function compare(shown: string[], printed: string[]): ["-" | "+" | " ", string][] {
	const [before, after] = [shown, printed].map((lines) => lines.slice(0, COMPARED)) as [string[], string[]];
	const longest = before.map(() => new Array<number>(after.length + 1).fill(0)).concat([new Array<number>(after.length + 1).fill(0)]);
	const at = (i: number, j: number) => longest[i]?.[j] ?? 0;
	for (let i = before.length - 1; i >= 0; i--) {
		for (let j = after.length - 1; j >= 0; j--) {
			(longest[i] as number[])[j] = before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
		}
	}
	const rows: ["-" | "+" | " ", string][] = [];
	let [i, j] = [0, 0];
	while (i < before.length || j < after.length) {
		if (i < before.length && j < after.length && before[i] === after[j]) {
			rows.push([" ", before[i++] as string]);
			j++;
		} else if (i < before.length && (j >= after.length || at(i + 1, j) >= at(i, j + 1))) {
			rows.push(["-", before[i++] as string]);
		} else {
			rows.push(["+", after[j++] as string]);
		}
	}
	return rows;
}
