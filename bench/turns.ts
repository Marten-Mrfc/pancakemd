import { existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const HELP = `usage: bun bench/turns.ts <site> "<name>=<command>" ["<name>=<command>" ...] [--rounds <n>] [--again]

  Runs commands on one site by turns and compares them with the first: the time until it ends, the processor time of all
  threads together, and memory. Processor time shows small differences best, because other work on the computer hardly
  changes it. Variables can stand before a command, such as "one=BUN_JSC_useFTLJIT=false bun cli.ts build".

  --rounds   runs of each command that count (default 9)
  --again    measure a second build, right after one that does not count. Otherwise every build is a first one`;

interface Runner {
	name: string;
	command: string[];
	env: Record<string, string>;
	wall: number[];
	cpu: number[];
	memory: number[];
}

const VARIABLE = /^([A-Za-z_]\w*)=(.*)$/;

function runner(text: string): Runner {
	const [, name, line] = text.match(/^([^=]+)=(.+)$/s) ?? [];
	if (!name || !line) {
		throw new Error(`Expected "<name>=<command>", got ${text}`);
	}
	const words = line.trim().split(/\s+/);
	const start = words.findIndex((word) => !VARIABLE.test(word));
	const variables = words.slice(0, start).map((word) => VARIABLE.exec(word)?.slice(1) as [string, string]);
	return { name, command: words.slice(start), env: Object.fromEntries(variables), wall: [], cpu: [], memory: [] };
}

function median(values: number[]): number {
	return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

/** Only what a build made. */
function forget(site: string): void {
	if (existsSync(join(site, "dist/_pancakemd"))) {
		rmSync(join(site, "dist"), { recursive: true });
	}
	rmSync(join(site, "node_modules/.cache/pancakemd"), { recursive: true, force: true });
}

async function run({ name, command, env, wall, cpu, memory }: Runner, site: string, counts: boolean): Promise<void> {
	// Some cloud shells set options for Bun that users do not have.
	const { BUN_OPTIONS: _, ...own } = process.env;
	const started = performance.now();
	const proc = Bun.spawn(command, { cwd: site, env: { ...own, ...env }, stdout: "ignore", stderr: "pipe" });
	const code = await proc.exited;
	const millis = performance.now() - started;
	if (code !== 0) {
		throw new Error(`${name} failed:\n${await new Response(proc.stderr).text()}`);
	}
	const used = proc.resourceUsage();
	if (counts && used) {
		wall.push(millis);
		cpu.push(Number(used.cpuTime.total) / 1000);
		memory.push(used.maxRSS / 1e6);
	}
}

function row({ wall, cpu, memory }: Runner, first: Runner): Record<string, string> {
	const change = (values: number[], base: number[]) => {
		const percent = (median(values) / median(base) - 1) * 100;
		return `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;
	};
	return {
		Time: `${median(wall).toFixed(0)} ms`,
		Least: `${Math.min(...wall).toFixed(0)} ms`,
		Change: change(wall, first.wall),
		Processor: `${median(cpu).toFixed(0)} ms`,
		"Change ": change(cpu, first.cpu),
		Memory: `${median(memory).toFixed(0)} MB`,
	};
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { rounds: { type: "string", default: "9" }, again: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});
const [folder, ...commands] = positionals;
if (values.help || !folder || commands.length === 0) {
	console.log(HELP);
	process.exit(values.help ? 0 : 1);
}
const site = resolve(folder);
const runners = commands.map(runner);
for (let round = 0; round <= Number(values.rounds); round++) {
	for (const item of round % 2 === 0 ? runners : runners.toReversed()) {
		forget(site);
		if (values.again) {
			await run(item, site, false);
		}
		// The first round fills the file cache of the system.
		await run(item, site, round > 0);
	}
}
console.table(Object.fromEntries(runners.map((item) => [item.name, row(item, runners[0] as Runner)])));
