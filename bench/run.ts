import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { Sample } from "./measure";
import { compileCommands } from "./program";
import { generate } from "./site";

const HELP = `usage: bun bench/run.ts [pages] [--compare <branch or commit>] [--rounds <n>] [--only <text>]

  pages       size of the generated site (default 1000)
  --compare   run the same site on another version too, taking turns, and show the difference
  --rounds    runs per version; the median counts (default 1, or 3 with --compare)
  --only      copy only kitchen sink pages with this in their path, such as layout; fair next to a version
              that does not have the newer components`;

const ROOT = join(import.meta.dir, "..");
const COMPARE = join(import.meta.dir, ".compare");
const PORT = 4510;
const KB = 1024;

interface Measure {
	key: keyof Sample;
	label: string;
	limit?: number;
	/** Largest growth in percent compared with the other version. */
	growth?: number;
}

/** Limits come from CONTRACTS.md, section 7. */
const MEASURES: Measure[] = [
	{ key: "build", label: "Cold build, wall time", growth: 3 },
	{ key: "ready", label: "Dev server ready" },
	{ key: "firstPage", label: "Dev first page render" },
	{ key: "contentNotify", label: "Content edit: save to browser notified" },
	{ key: "contentFresh", label: "Content edit: save to fresh HTML", limit: 15 },
	{ key: "componentNotify", label: "Component edit: save to browser notified" },
	{ key: "componentFresh", label: "Component edit: save to fresh HTML", limit: 50 },
	{ key: "cssText", label: "CSS on a page with only text, gzipped", limit: 10.5 * KB },
	{ key: "cssMost", label: "CSS on the heaviest page, gzipped", limit: 18 * KB },
	{ key: "cssAll", label: "CSS of all components, gzipped, for information" },
	{ key: "jsText", label: "JavaScript on a page with only text, gzipped", limit: 7 * KB },
	{ key: "jsMost", label: "JavaScript on the heaviest page, gzipped", limit: 16 * KB },
	{ key: "jsAll", label: "JavaScript of all components, gzipped, for information" },
];

async function run(command: string[], cwd: string, env: Record<string, string> = {}): Promise<string> {
	const proc = Bun.spawn(command, { cwd, env: { ...process.env, ...env }, stdout: "pipe", stderr: "pipe" });
	const [output, errors, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (code !== 0) {
		throw new Error(`${command.join(" ")} failed in ${cwd}\n${output}${errors}`);
	}
	return output.trim();
}

const git = (...args: string[]) => run(["git", ...args], ROOT);

async function resolveCommit(ref: string): Promise<string> {
	await git("fetch", "--quiet", "origin", ref).catch(() => "");
	return git("rev-parse", "--verify", `origin/${ref}^{commit}`).catch(() => git("rev-parse", "--verify", `${ref}^{commit}`));
}

/** Checks out a commit in bench/.compare with its own engine and dependencies. Kept for the next run. */
async function checkout(commit: string): Promise<string> {
	const tree = join(COMPARE, commit.slice(0, 12));
	const binary = join(tree, "packages/pancakemd/native/pancakemd.node");
	if (existsSync(binary)) {
		return tree;
	}
	for (const old of existsSync(COMPARE) ? readdirSync(COMPARE) : []) {
		await git("worktree", "remove", "--force", join(COMPARE, old));
	}
	await git("worktree", "prune");
	await git("worktree", "add", "--detach", tree, commit);
	await run(["bun", "install", "--frozen-lockfile"], tree);
	const target = join(ROOT, "target/compare");
	await run(["cargo", "build", "--release", "-p", "pancakemd-node"], tree, { CARGO_TARGET_DIR: target });
	const library = { darwin: "libpancakemd_node.dylib", win32: "pancakemd_node.dll" }[process.platform as string];
	mkdirSync(join(tree, "packages/pancakemd/native"), { recursive: true });
	cpSync(join(target, "release", library ?? "libpancakemd_node.so"), binary);
	return tree;
}

async function sample(tree: string, site: string): Promise<Sample> {
	const output = await run(["bun", join(import.meta.dir, "measure.ts"), tree, site, String(PORT)], site);
	return JSON.parse(output.split("\n").at(-1) ?? "") as Sample;
}

function medians(samples: Sample[]): Sample {
	const middle = (key: keyof Sample) => samples.map((s) => s[key]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
	return Object.fromEntries(MEASURES.map(({ key }) => [key, middle(key)])) as unknown as Sample;
}

const isSize = (key: keyof Sample) => /^(css|js)/.test(key);

function format(key: keyof Sample, value: number): string {
	if (isSize(key)) {
		return `${(value / KB).toFixed(1)} kB`;
	}
	return value < 100 ? `${value.toFixed(1)} ms` : `${value.toFixed(0)} ms`;
}

function verdict({ key, limit, growth }: Measure, now: Sample, before?: Sample): string {
	if (limit !== undefined && now[key] > limit) {
		return `over the limit of ${format(key, limit)}`;
	}
	if (growth !== undefined && before && (now[key] / before[key] - 1) * 100 > growth) {
		return `grew more than ${growth}%`;
	}
	return "";
}

function table(head: string[], rows: string[][]): string {
	return [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { compare: { type: "string" }, rounds: { type: "string" }, only: { type: "string" }, help: { type: "boolean" } },
});
const pages = Number(positionals[0] ?? 1000);
const rounds = Number(values.rounds ?? (values.compare ? 3 : 1));
if (values.help || !Number.isInteger(pages) || pages < 1 || !Number.isInteger(rounds) || rounds < 1) {
	console.log(HELP);
	process.exit(values.help ? 0 : 1);
}

const versions: { tree: string; site: string; samples: Sample[] }[] = [];
const add = async (tree: string) => {
	for (const command of compileCommands(tree)) {
		await run(command, tree);
	}
	versions.push({ tree, site: join(tree, "bench/.site"), samples: [] });
};
let other = "";
if (values.compare) {
	const commit = await resolveCommit(values.compare);
	other = `${values.compare} (${commit.slice(0, 7)})`;
	console.log(`preparing ${other}`);
	const tree = await checkout(commit);
	await run(["bun", "run", "build:native"], ROOT);
	await add(tree);
}
await add(ROOT);

const total = versions.map(({ site }) => generate(site, pages, values.only))[0] ?? 0;
console.log(`${total} pages, ${availableParallelism()} CPU cores, ${rounds} round${rounds === 1 ? "" : "s"} per version`);
for (let round = 0; round < rounds; round++) {
	for (const version of round % 2 === 0 ? versions : [...versions].reverse()) {
		version.samples.push(await sample(version.tree, version.site));
	}
}

const now = medians(versions.at(-1)?.samples ?? []);
const before = values.compare ? medians(versions[0]?.samples ?? []) : undefined;
const rows = MEASURES.map((measure) => {
	const { key, label } = measure;
	const result = [label, ...(before ? [format(key, before[key])] : []), format(key, now[key])];
	const change = before ? [`${now[key] >= before[key] ? "+" : ""}${((now[key] / before[key] - 1) * 100).toFixed(1)}%`] : [];
	return [...result, ...change, verdict(measure, now, before)];
});
const head = before ? ["Measure", other, "This version", "Change", "Budget"] : ["Measure", "Result", "Budget"];
const report = table(head, rows);
console.log(`\n${report}`);
if (process.env.GITHUB_STEP_SUMMARY) {
	appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## pancakemd benchmark, ${total} pages\n\n${report}\n`);
}

// Times depend on how busy the machine is, so only the sizes fail the run.
const tooLarge = MEASURES.filter(({ key, limit }) => isSize(key) && limit !== undefined && now[key] > limit);
if (tooLarge.length > 0) {
	console.error(`\nToo large: ${tooLarge.map(({ label }) => label).join("; ")}. The limits are in CONTRACTS.md, section 7.`);
}
process.exit(tooLarge.length > 0 ? 1 : 0);
