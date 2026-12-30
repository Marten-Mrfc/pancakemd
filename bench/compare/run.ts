import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, release, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Browser, chromium } from "@playwright/test";
import { read, write } from "./browse";
import { MANAGERS, forgetDownloads, install, prepare, repair } from "./install";
import { type Kind, routeOf } from "./pages";
import { TooSlow, emptied, memoryOf, run, settle } from "./process";
import type { Result, Run } from "./result";
import { type Site, type Source, TOOLS, WORK, change, check, create, readBefore, remove, rename, weigh } from "./sites";

const HELP = `usage: bun bench/compare/run.ts [session ...] [--tools <a,b>] [--rounds <n>] [--practice <n>] [--pages <n>] [--out <file>]

Compares PancakeMD with other tools. All tools are installed from a registry on this computer, get the same pages, and
take turns in another order each round. The pages of every build are checked for their newest text. Every single run
goes into the file of --out (default bench/results/<today>.json); a session that runs again replaces itself there.
Pack PancakeMD first: bun bench/compare/pack.ts. Then make the page with bun bench/compare/page.ts.`;

const MINUTE = 60_000;
const LIMIT = 10 * MINUTE;
const ROOT = join(import.meta.dir, "../..");

type Add = (scenario: string, values: Partial<Run> & { value: number }) => void;

interface Session {
	about: string;
	tools: (name: string) => boolean;
	rounds: number;
	/** Rounds before the ones that count, to fill the file cache of the system. */
	practice?: number;
	pages: number;
	kind?: Kind;
	/** One round of one tool. */
	round: (site: Site, n: number, add: Add, source: Source) => Promise<void>;
}

let browser: Browser | undefined;
const chrome = async () => (browser = browser?.isConnected() ? browser : await chromium.launch({ handleSIGINT: false, handleSIGTERM: false }));
const every = () => true;
const isNpm = (name: string) => !["mkdocs-material", "zensical", "pancakemd-again"].includes(name);
const notAgain = (name: string) => name !== "pancakemd-again";
const isSlow = (site: Site) => site.tool.slow === true;

function forget({ root, tool }: Site): void {
	remove(root, [tool.out, ...tool.caches]);
}

type Measured = Pick<Run, "value" | "cpu" | "disturbed">;

async function build(site: Site, before: string[] = []): Promise<Measured> {
	await settle(readBefore(site));
	const count = emptied();
	const { time, cpu } = await run([...before, ...site.tool.build], site.root, site.env, LIMIT);
	const disturbed = emptied() > count;
	check(site);
	return { value: time, cpu, ...(disturbed ? { disturbed } : {}) };
}

async function peak(site: Site): Promise<number> {
	let pid = 0;
	let most = 0;
	let done = false;
	const watching = (async () => {
		while (!done) {
			most = pid ? Math.max(most, memoryOf(pid)) : 0;
			await Bun.sleep(10);
		}
	})();
	await run(site.tool.build, site.root, site.env, LIMIT, (started) => (pid = started));
	done = true;
	await watching;
	return most;
}

const REAL = process.env.REAL_DOCS ?? join(WORK, "real/package/docs/content");

const SESSIONS: Record<string, Session> = {
	everyday: {
		about: "First build, builds again, dev mode and saves",
		tools: every,
		rounds: 10,
		practice: 1,
		pages: 1000,
		async round(site, n, add) {
			forget(site);
			add("first", await build(site));
			const { files, bytes } = weigh(join(site.root, site.tool.out));
			add("files", { value: files });
			add("bytes", { value: bytes });
			add("same", await build(site));
			change(site, 11, `round-${n}`);
			add("changed", await build(site));
			await settle(readBefore(site));
			const { start, saves } = await write(site, await chrome(), `round-${n}`, 3);
			add("dev", { value: start });
			saves.forEach((value) => add("save", { value }));
		},
	},
	install: {
		about: "Installs with npm or uv over a home connection of 200 Mbit/s and 50 ms",
		tools: notAgain,
		rounds: 5,
		practice: 1,
		pages: 10,
		async round(site, _, add) {
			forget(site);
			forgetDownloads(site);
			const first = await install(site, { slow: true, locked: false });
			add("nothing", { value: first.time, cpu: first.cpu });
			add("site", { value: first.time + (await build(site)).value });
			add("packages-bytes", { value: weigh(join(site.root, isNpm(site.name) ? "node_modules" : ".venv")).bytes });
			if (isNpm(site.name)) {
				forgetDownloads(site);
				add("clone", { value: (await install(site, { slow: true, locked: true })).time });
				add("clone-bytes", { value: weigh(join(site.root, "node_modules")).bytes });
				if (site.name === "pancakemd") {
					await repair(site);
					forgetDownloads(site);
					add("repaired", { value: (await install(site, { slow: true, locked: true })).time });
					add("repaired-bytes", { value: weigh(join(site.root, "node_modules")).bytes });
				}
			}
			add("again", { value: (await install(site, { slow: true, locked: isNpm(site.name) })).time });
		},
	},
	managers: {
		about: "The same first install with other package managers",
		tools: (name) => ["pancakemd", "vitepress", "starlight", "docusaurus"].includes(name),
		rounds: 5,
		practice: 1,
		pages: 10,
		async round(site, n, add) {
			for (const [i] of MANAGERS.entries()) {
				const manager = MANAGERS[(i + n) % MANAGERS.length] ?? "npm";
				forgetDownloads(site);
				add(manager, { value: (await install(site, { slow: true, locked: false }, manager)).time });
				await build(site);
			}
			remove(site.root, ["node_modules"]);
			await prepare(site);
		},
	},
	changes: {
		about: "Builds again after other changes, for the tools that use the build before it",
		tools: (name) => TOOLS[name]?.keeps === true && name !== "hugo-hextra" && notAgain(name),
		rounds: 5,
		pages: 1000,
		async round(site, n, add, source) {
			const total = "pages" in source ? source.pages : 0;
			await build(site);
			change(site, 11, `round-${n}`, `Page 11 at ${n}`);
			add("title", await build(site));
			change(site, total + n);
			add("added", await build(site));
			remove(site.root, [`${site.tool.pages}/${routeOf(total + n)}.md`]);
			site.wanted.delete(routeOf(total + n));
			add("removed", await build(site));
			for (let i = 20; i < total; i += 10) {
				change(site, i, `round-${n}`);
			}
			add("tenth", await build(site));
			rename(site, `Bench${n}`);
			add("config", await build(site));
		},
	},
	memory: {
		about: "Memory of all processes together. Watching it makes a build slower, so no times come from here",
		tools: notAgain,
		rounds: 3,
		pages: 1000,
		async round(site, n, add) {
			forget(site);
			add("build", { value: await peak(site) });
			const { memoryAtStart, memoryAtEnd, saves } = await write(site, await chrome(), `round-${n}`, 100, 0.75 * MINUTE);
			add("dev", { value: memoryAtStart });
			add("dev-end", { value: memoryAtEnd });
			add("dev-saves", { value: saves.length });
		},
	},
	reading: {
		about: "A built page on a slow phone: processor 6 times slower, 1.6 Mbit/s and 150 ms delay",
		tools: (name) => notAgain(name) && name !== "hugo-bare",
		rounds: 9,
		pages: 1000,
		async round(site, _, add) {
			if (!existsSync(join(site.root, site.tool.out))) {
				await build(site);
			}
			for (const [name, value] of Object.entries(await read(site, await chrome()))) {
				value === undefined || add(name, { value });
			}
		},
	},
	...Object.fromEntries(
		[1, 10, 100, 10_000].map((pages) => [
			`size-${pages}`,
			{
				about: `First build of ${pages} ${pages === 1 ? "page" : "pages"}`,
				// Hextra writes the whole sidebar in every page, which would be more than 100 GB.
				tools: (name: string) => notAgain(name) && (pages < 1000 || name !== "hugo-hextra"),
				rounds: pages < 1000 ? 10 : 3,
				practice: pages < 1000 ? 1 : 0,
				pages,
				async round(site: Site, _: number, add: Add) {
					// Node stops at about 2 GB by itself, which is too little for some tools here.
					if (pages > 1000) {
						site.env.NODE_OPTIONS = "--max-old-space-size=8192";
					}
					forget(site);
					add("first", await build(site));
				},
			} satisfies Session,
		]),
	),
	cores: {
		about: "First build with fewer cores",
		tools: (name) => notAgain(name) && name !== "hugo-hextra" && name !== "vitepress",
		rounds: 3,
		pages: 1000,
		async round(site, _, add) {
			for (const cores of [1, 2, 4].filter((count) => count <= availableParallelism())) {
				forget(site);
				add(`${cores}`, await build(site, ["taskset", "--cpu-list", `0-${cores - 1}`]));
			}
		},
	},
	...Object.fromEntries(
		(["text", "code", "pictures"] as const).map((kind) => [
			`kind-${kind}`,
			{
				about: `First build of 200 pages with mostly ${kind}`,
				// In Hugo a picture beside a page needs another arrangement of the folders than in the other tools.
				tools: (name: string) => notAgain(name) && !(kind === "pictures" && name.startsWith("hugo")),
				rounds: 5,
				practice: 1,
				pages: 200,
				kind,
				async round(site: Site, _: number, add: Add) {
					forget(site);
					add("first", await build(site));
				},
			} satisfies Session,
		]),
	),
	real: {
		about: "First build of the documentation of npm 12.2.3, the same 87 files in every tool",
		tools: notAgain,
		rounds: 10,
		practice: 1,
		pages: 0,
		async round(site, _, add) {
			forget(site);
			add("first", await build(site));
		},
	},
};

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		tools: { type: "string" },
		rounds: { type: "string" },
		practice: { type: "string" },
		pages: { type: "string" },
		out: { type: "string", default: join(ROOT, `bench/results/${new Date().toISOString().slice(0, 10)}.json`) },
		help: { type: "boolean", short: "h" },
	},
});
const unknown = [...positionals.filter((name) => !SESSIONS[name]), ...(values.tools?.split(",").filter((name) => !TOOLS[name]) ?? [])];
if (values.help || unknown.length > 0) {
	console.log(`${HELP}\n\nSessions:\n${Object.entries(SESSIONS).map(([name, { about }]) => `  ${name.padEnd(14)} ${about}`).join("\n")}\n\nTools: ${Object.keys(TOOLS).join(", ")}`);
	process.exit(values.help ? 0 : 1);
}

const packed = join(WORK, "registry/own/packed.json");
if (!existsSync(packed)) {
	throw new Error("PancakeMD is not packed yet: bun bench/compare/pack.ts");
}
const out = resolve(values.out);
const result: Result = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : { sessions: {} };
const version = (...command: string[]) => Bun.spawnSync(command).stdout.toString().trim();

/** One line per run, so that the file can be read and compared. */
function save(): void {
	mkdirSync(dirname(out), { recursive: true });
	const text = JSON.stringify(result, (key, value) => (key === "runs" ? value.map((run: Run) => JSON.stringify(run)) : value), "\t");
	writeFileSync(out, `${text.replace(/"(\{\\".*?\})"(,?)$/gm, (_, run: string, comma: string) => run.replaceAll('\\"', '"') + comma)}\n`);
}

const servers = Bun.spawn(["bun", join(import.meta.dir, "registry.ts"), join(WORK, "registry")], { stdout: "pipe", stderr: "inherit" });
await servers.stdout.getReader().read();

/** What was started goes along when the measuring is stopped. */
function stop(): void {
	servers.kill();
	Bun.spawnSync(["pkill", "-KILL", "-f", WORK]);
	process.exit(1);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function hold(name: string, session: Session): Promise<void> {
	const source: Source = name === "real" ? { real: REAL } : { kind: session.kind ?? "plain", pages: Number(values.pages ?? session.pages) };
	const names = (values.tools?.split(",") ?? Object.keys(TOOLS)).filter((one) => session.tools(one) && (TOOLS[one]?.only?.includes(name) ?? true));
	const sites: Site[] = [];
	for (const one of names) {
		const site = create(one, source);
		await prepare(site);
		sites.push(site);
	}
	const rounds = Number(values.rounds ?? session.rounds);
	const practice = Number(values.practice ?? session.practice ?? 0);
	const runs: Run[] = [];
	const failures: string[] = [];
	const given = new Set<Site>();
	result.sessions[name] = {
		about: session.about,
		date: new Date().toISOString(),
		pages: "pages" in source ? source.pages : (sites[0]?.wanted.size ?? 0),
		rounds,
		pancakemd: JSON.parse(readFileSync(packed, "utf8")).commit,
		machine: { cores: availableParallelism(), processor: cpus()[0]?.model ?? "", memory: totalmem(), system: `Linux ${release()}`, node: version("node", "-v"), npm: version("npm", "-v") },
		failures,
		runs,
	};
	for (let n = 1 - practice; n <= rounds; n++) {
		for (const [i] of sites.entries()) {
			const site = sites[(i + n + sites.length) % sites.length] as Site;
			// Tools that need long take part in half of ten rounds. Their times differ so much that five are enough.
			if (given.has(site) || (rounds === 10 && isSlow(site) && n % 2 === 1)) {
				continue;
			}
			const add: Add = (scenario, { value, cpu, disturbed }) => {
				console.error(`${name} ${n} ${site.name} ${scenario} ${Math.round(value)}${disturbed ? " disturbed" : ""}`);
				n > 0 && runs.push({ tool: site.name, scenario, round: n, value: Math.round(value * 100) / 100, ...(cpu ? { cpu: Math.round(cpu) } : {}), ...(disturbed ? { disturbed } : {}) });
			};
			await session.round(site, n, add, source).catch((error: Error) => {
				failures.push(`${site.name}, round ${n}: ${error.message}`);
				console.error(failures.at(-1));
				error instanceof TooSlow && given.add(site);
			});
			save();
		}
	}
}

for (const name of positionals.length > 0 ? positionals : Object.keys(SESSIONS)) {
	await hold(name, SESSIONS[name] as Session);
}
await browser?.close();
servers.kill();
process.exit(0);
