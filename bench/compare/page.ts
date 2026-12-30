import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Held, Result, Run } from "./result";
import { TOOLS } from "./sites";
import { median, ratio } from "./stats";

/**
 * Makes the Benchmarks page of the documentation: bun bench/compare/page.ts [<results>]
 * The words stand in benchmarks.md beside this file. Every {{name}} in it becomes a table of the runs, so no figure on
 * the page is typed by hand.
 */
const ROOT = join(import.meta.dir, "../..");
const RESULTS = join(ROOT, "bench/results");
const ENOUGH = 3;

const newest = readdirSync(RESULTS).filter((name) => name.endsWith(".json")).sort().at(-1);
const file = process.argv[2] ?? join(RESULTS, newest ?? "");
const { sessions } = JSON.parse(readFileSync(file, "utf8")) as Result;

type Show = (value: number) => string;

const time: Show = (millis) => (millis < 100 ? `${Math.round(millis)} ms` : millis < 10_000 ? `${(millis / 1000).toFixed(2)} s` : `${(millis / 1000).toFixed(1)} s`);
const size: Show = (bytes) => (bytes < 1e8 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);
const count: Show = (value) => Math.round(value).toLocaleString("en-US");
const kilobytes: Show = (value) => `${Math.round(value)} kB`;

function session(name: string): Held {
	const held = sessions[name];
	if (!held) {
		throw new Error(`${file} has no session "${name}"`);
	}
	return held;
}

/** Runs that something outside the benchmark disturbed are left out, unless that leaves too few. */
function valuesOf(name: string, tool: string, scenario: string, of: (run: Run) => number | undefined = (run) => run.value): number[] {
	const all = session(name).runs.filter((run) => run.tool === tool && run.scenario === scenario);
	const quiet = all.filter((run) => !run.disturbed);
	return (quiet.length >= ENOUGH ? quiet : all).flatMap((run) => of(run) ?? []);
}

interface Column {
	head: string;
	/** Session and scenario. */
	from: [string, string];
	show: Show;
	of?: (run: Run) => number | undefined;
}

const label = (tool: string) => (tool === "pancakemd" ? "**PancakeMD**" : (TOOLS[tool]?.label ?? tool));

function table(head: string[], rows: string[][]): string {
	return [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}

function toolsIn(columns: Column[]): string[] {
	const all = new Set(columns.flatMap(({ from: [name] }) => session(name).runs.map((run) => run.tool)));
	return [...all].filter((tool) => tool !== "pancakemd-again");
}

function cell(tool: string, { from: [name, scenario], show, of }: Column): string {
	const values = valuesOf(name, tool, scenario, of);
	if (values.length > 0) {
		return show(median(values));
	}
	const late = session(name).failures.find((text) => text.startsWith(`${tool},`));
	return late ? (late.includes("not done after") ? "over 10 min" : /heap out of memory/i.test(late) ? "out of memory" : "failed") : "–";
}

/** A row per tool, the best in the first column on top. */
function compare(columns: Column[]): string {
	const first = columns[0] as Column;
	const place = (tool: string) => {
		const values = valuesOf(first.from[0], tool, first.from[1], first.of);
		return values.length > 0 ? median(values) : Number.POSITIVE_INFINITY;
	};
	const tools = toolsIn(columns).sort((a, b) => place(a) - place(b));
	return table(["Tool", ...columns.map(({ head }) => head)], tools.map((tool) => [label(tool), ...columns.map((column) => cell(tool, column))]));
}

/** Lowest and highest of every tool, how often it ran, and how many times as long as PancakeMD it took. */
function spread(name: string, scenario: string): string {
	const own = valuesOf(name, "pancakemd", scenario);
	const tools = [...new Set(session(name).runs.map((run) => run.tool))].filter((tool) => valuesOf(name, tool, scenario).length > 0);
	const rows = tools
		.map((tool) => ({ tool, values: valuesOf(name, tool, scenario) }))
		.sort((a, b) => median(a.values) - median(b.values))
		.map(({ tool, values }) => {
			const { middle, low, high } = ratio(values, own);
			const digits = (value: number) => value.toFixed(value < 10 ? 2 : 0);
			const times = tool === "pancakemd" ? "1" : `${digits(middle)} (${digits(low)} to ${digits(high)})`;
			return [label(tool), time(median(values)), `${time(Math.min(...values))} to ${time(Math.max(...values))}`, `${values.length}`, times];
		});
	return table(["Tool", "Median", "Lowest to highest", "Runs", "Times PancakeMD"], rows);
}

const column = (head: string, name: string, scenario: string, show = time, of?: Column["of"]): Column => ({ head, from: [name, scenario], show, of });
const HEADS = { npm: "npm", pnpm: "pnpm", yarn: "Yarn", bun: "Bun" };
const day = (date: string) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function about(): string {
	const { machine, date } = session("everyday");
	const all = Object.values(sessions);
	const runs = all.reduce((sum, held) => sum + held.runs.length, 0);
	const disturbed = all.reduce((sum, held) => sum + held.runs.filter((run) => run.disturbed).length, 0);
	return table(
		["What", "Value"],
		[
			["Date", day(date)],
			["Computer", `Cloud computer with ${machine.cores} cores of an ${machine.processor.replace(/\s+/g, " ")}, ${Math.round(machine.memory / 2 ** 30)} GB`],
			["System", `${machine.system}, Node ${machine.node.slice(1)}, npm ${machine.npm}`],
			["Measured values", `${count(runs)}, of which ${disturbed} were disturbed`],
		],
	);
}

/** Sessions can be from different versions of PancakeMD, so every table can be looked up here. */
function measured(): string {
	const rows = Object.entries(sessions).map(([name, held]) => [`\`${name}\``, held.about, `${held.rounds}`, `\`${held.pancakemd}\``]);
	return table(["Session", "What", "Rounds", "PancakeMD"], rows);
}

function failures(): string {
	const all = Object.entries(sessions).flatMap(([name, held]) => held.failures.map((text) => `- In "${name}": ${text.split("\n")[0]}`));
	return all.length > 0 ? all.join("\n") : "- None";
}

const PARTS: Record<string, () => string> = {
	first: () => compare([column("First build", "everyday", "first"), column("Processor time", "everyday", "first", time, (run) => run.cpu), column("Files", "everyday", "files", count), column("Size", "everyday", "bytes", size)]),
	"first-spread": () => spread("everyday", "first"),
	again: () => compare([column("Nothing changed", "everyday", "same"), column("One text changed", "everyday", "changed")]),
	changes: () =>
		compare([column("A title", "changes", "title"), column("Page added", "changes", "added"), column("Page removed", "changes", "removed"), column("10% of the texts", "changes", "tenth"), column("Site title", "changes", "config")]),
	writing: () => compare([column("Save to screen", "everyday", "save"), column("Start to screen", "everyday", "dev")]),
	"writing-spread": () => spread("everyday", "save"),
	install: () => compare([column("Nothing here yet", "install", "nothing"), column("And a built site", "install", "site"), column("After a clone", "install", "clone"), column("Lock file repaired", "install", "repaired"), column("Downloaded before", "install", "again"), column("On disk", "install", "packages-bytes", size)]),
	managers: () => compare(Object.entries(HEADS).map(([key, head]) => column(head, "managers", key))),
	sizes: () => compare([column("1 page", "size-1", "first"), column("10", "size-10", "first"), column("100", "size-100", "first"), column("1,000", "everyday", "first"), column("10,000", "size-10000", "first")]),
	cores: () => compare(["1", "2", "4"].map((cores) => column(cores === "1" ? "1 core" : `${cores} cores`, "cores", cores))),
	kinds: () => compare([column("npm's docs", "real", "first"), column("Text", "kind-text", "first"), column("Code", "kind-code", "first"), column("Pictures", "kind-pictures", "first")]),
	reading: () =>
		compare([
			column("First text", "reading", "paint"),
			column("Largest part", "reading", "largest"),
			column("Does not respond", "reading", "blocked"),
			column("Download", "reading", "kilobytes", kilobytes),
			column("Requests", "reading", "requests", count),
		]),
	moving: () => compare([column("Next page", "reading", "next"), column("First search result", "reading", "search")]),
	memory: () => compare([column("Most during a build", "memory", "build", size), column("Dev mode, started", "memory", "dev", size), column("After saves", "memory", "dev-end", size), column("Saves", "memory", "dev-saves", count)]),
	makes: () => table(["Tool", "What its build makes"], Object.entries(TOOLS).filter(([name, { only }]) => name !== "pancakemd-again" && !only).map(([name, { makes }]) => [label(name), makes])),
	about,
	measured,
	failures,
};

const words = readFileSync(join(import.meta.dir, "benchmarks.md"), "utf8");
const page = words.replace(/\{\{([\w-]+)\}\}/g, (_, name: string) => {
	const part = PARTS[name];
	if (!part) {
		throw new Error(`benchmarks.md asks for "${name}", which is not in page.ts`);
	}
	return part();
});
writeFileSync(join(ROOT, "docs/content/reference/07-benchmarks.md"), page);
console.log("wrote docs/content/reference/07-benchmarks.md");
