import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const HELP = `usage: bun bench/profile.ts <site> "<command>" [--top <n>] [--keep]

  Where the processor time of a command goes, with the engine, Bun and the kernel in one view. Linux only.
  Needs perf: apt-get install linux-tools-generic. Names of functions in the engine need a build that keeps them:

    CARGO_PROFILE_RELEASE_STRIP=false CARGO_PROFILE_RELEASE_DEBUG=line-tables-only \\
      RUSTFLAGS="-C force-frame-pointers=yes" bun run build:native

  and cargo install rustfilt, to read them. For JavaScript use pancakemd build --profile or bun --cpu-prof.

  --top    lines in each list (default 25)
  --keep   leave the output of an earlier build, as for a second build`;

const TOOLS = "/usr/lib/linux-tools";
const PER_SECOND = 5000;
const FRAME = /^\s*[0-9a-f]+ (.*) \((.*)\)$/;

interface Frame {
	name: string;
	library: string;
}

interface Stack {
	thread: string;
	frames: Frame[];
}

/** On Ubuntu the `perf` in the path only works with a package for the exact kernel. */
function perf(): string {
	const installed = existsSync(TOOLS) ? readdirSync(TOOLS).map((version) => join(TOOLS, version, "perf")) : [];
	const found = installed.find((file) => existsSync(file)) ?? Bun.which("perf");
	if (!found) {
		throw new Error("perf is not installed: apt-get install linux-tools-generic");
	}
	return found;
}

/** One block of lines for each sample: the thread, then the functions from the inside out. */
function* stacks(script: string): Generator<Stack> {
	for (const block of script.split("\n\n")) {
		const [thread, ...lines] = block.trim().split("\n");
		const frames = lines.flatMap((line): Frame[] => {
			const [, name, path] = FRAME.exec(line) ?? [];
			return name && path ? [{ name: name.replace(/\+0x[0-9a-f]+$/, "").replace(/\.llvm\.\d+$/, ""), library: basename(path).replace("[kernel.kallsyms]", "kernel") }] : [];
		});
		if (thread && frames.length > 0) {
			yield { thread: thread.trim(), frames };
		}
	}
}

class Tally {
	private counts = new Map<string, number>();

	add(name: string): void {
		this.counts.set(name, (this.counts.get(name) ?? 0) + 1);
	}

	print(title: string, total: number, top: number, readable: (name: string) => string = (name) => name): void {
		console.log(`\n${title}`);
		for (const [name, count] of [...this.counts].sort(([, a], [, b]) => b - a).slice(0, top)) {
			console.log(`${((count / total) * 100).toFixed(1).padStart(6)}%  ${((count / PER_SECOND) * 1000).toFixed(1).padStart(7)} ms  ${readable(name)}`);
		}
	}

	get names(): string[] {
		return [...this.counts.keys()];
	}
}

/** Names as in the source, without the types in them. */
function readableNames(names: string[]): (name: string) => string {
	const filter = Bun.which("rustfilt");
	if (!filter) {
		return (name) => name.slice(0, 140);
	}
	const lines = Bun.spawnSync([filter], { stdin: Buffer.from(names.join("\n")) }).stdout.toString().split("\n");
	const known = new Map(names.map((name, i) => [name, lines[i] ?? name]));
	return (name) => (known.get(name) ?? name).slice(0, 140);
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { top: { type: "string", default: "25" }, keep: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});
const [folder, command] = positionals;
if (values.help || !folder || !command) {
	console.log(HELP);
	process.exit(values.help ? 0 : 1);
}
const site = resolve(folder);
const tool = perf();
if (!values.keep && existsSync(join(site, "dist/_pancakemd"))) {
	rmSync(join(site, "dist"), { recursive: true });
	rmSync(join(site, "node_modules/.cache/pancakemd"), { recursive: true, force: true });
}
const scratch = mkdtempSync(join(tmpdir(), "pancakemd-profile-"));
const data = join(scratch, "perf.data");
const { BUN_OPTIONS: _, ...env } = process.env;
const recorded = Bun.spawnSync([tool, "record", "-q", "-F", String(PER_SECOND), "-e", "cpu-clock", "-g", "-o", data, "sh", "-c", `exec env ${command}`], { cwd: site, env });
if (recorded.exitCode !== 0) {
	throw new Error(`The command failed:\n${recorded.stdout}${recorded.stderr}`);
}
const script = Bun.spawnSync([tool, "script", "-i", data, "-F", "comm,ip,sym,dso"], { maxBuffer: 1 << 30 }).stdout.toString();
rmSync(scratch, { recursive: true });

const libraries = new Tally();
const threads = new Tally();
const own = new Tally();
let total = 0;
for (const { thread, frames } of stacks(script)) {
	const [inner] = frames as [Frame];
	const nearest = frames.find(({ name }) => name.includes("pancakemd"));
	total++;
	libraries.add(inner.library);
	threads.add(thread);
	own.add(nearest?.name ?? `(${inner.library}, thread ${thread})`);
}
const top = Number(values.top);
console.log(`${((total / PER_SECOND) * 1000).toFixed(0)} ms of processor time`);
libraries.print("By library, with the kernel", total, 10);
threads.print("By thread", total, 10);
own.print("By function of PancakeMD, with what it calls in other libraries and the kernel", total, top, readableNames(own.names));
