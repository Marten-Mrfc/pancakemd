import { mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Page, chromium } from "@playwright/test";
import { generate } from "./site";

const HELP = `usage: bun bench/dev.ts [pages] [--against <folder of another checkout>] [--rounds <n>] [--runs <n>] [--only <kinds>]

Measures what a writer waits for in "pancakemd dev", with a real browser: from the command to the first page, and from
saving a file to the change on the screen. Prints the median in milliseconds.

  pages       size of the generated site (default 1000)
  --against   another checkout of this repository, installed and with its engine built, that takes turns with this one
  --rounds    how often each version is started (default 1, or 3 with --against)
  --runs      edits of each kind per start (default 8)
  --pause     milliseconds between two edits (default 400)
  --only      kinds of edits, such as text,component`;

const ROOT = join(import.meta.dir, "..");
const SITE = join(import.meta.dir, ".site");
const PORT = 4530;
const PATIENCE = 20_000;
const ROUTE = "/docs/g000/probe/";
const TEXT = "Some text with a [link](./index.md), \`code\` and **bold** words that a writer would write in a page like this one.";
const PROBE_PAGE = [
	"---\ntitle: Probe\n---\n",
	'<Probe />\n\nSeen <span id="text">0</span> and :var[probe].\n',
	...Array.from({ length: 12 }, (_, i) => `## Part ${i}\n\n${TEXT}\n\n${TEXT}\n\n- One\n- Two\n\n\`\`\`ts\nconst part = ${i};\nexport function twice(value: number) { return value * 2; }\n\`\`\`\n`),
].join("\n");

interface Files {
	page: string;
	component: string;
	style: string;
	script: string;
	config: string;
	variables: string;
	moving: string;
	extra: (i: number) => string;
}

const FILES: Files = {
	page: join(SITE, "content/docs/g000/probe.mdx"),
	component: join(SITE, "components/Probe.tsx"),
	style: join(SITE, "components/Probe.css"),
	script: join(SITE, "components/Probe.client.ts"),
	config: join(SITE, "pancakemd.config.ts"),
	variables: join(SITE, "variables.yml"),
	moving: join(SITE, "content/docs/g000/moving.md"),
	extra: (i) => join(SITE, `content/docs/g000/extra-${i}.md`),
};

interface Edit {
	/** Changes something on the disk. */
	save: (value: string, i: number) => void;
	/** Gives the value once the page shows it. Runs in the browser, on every frame. */
	shown: string;
}

const EDITS: Record<string, Edit> = {
	text: {
		save: (value) => writeFileSync(FILES.page, PROBE_PAGE.replace('id="text">0', `id="text">${value}`)),
		shown: `document.getElementById("text")?.textContent`,
	},
	title: {
		save: (value) => writeFileSync(FILES.page, PROBE_PAGE.replace("title: Probe", `title: Probe ${value}`)),
		shown: `document.querySelector("h1")?.textContent.trim().split(" ")[1]`,
	},
	component: {
		save: (value) => writeFileSync(FILES.component, component(value)),
		shown: `document.getElementById("component")?.textContent`,
	},
	style: {
		save: (value) => writeFileSync(FILES.style, `:root { --probe: ${value}; }\n`),
		shown: `getComputedStyle(document.documentElement).getPropertyValue("--probe").trim()`,
	},
	script: {
		save: (value) => writeFileSync(FILES.script, script(value)),
		shown: `document.getElementById("component")?.dataset.script`,
	},
	variable: {
		save: (value) => writeFileSync(FILES.variables, variables(value)),
		shown: `document.getElementById("text")?.parentElement?.textContent.match(/value-(\\S+?)\\./)?.[1]`,
	},
	add: {
		save: (value, i) => writeFileSync(FILES.extra(i), `---\ntitle: Extra ${value}\n---\n\nHello.\n`),
		shown: `[...document.querySelectorAll('nav a[href*="/extra-"]')].at(-1)?.textContent.trim().split(" ")[1]`,
	},
	rename: {
		save: (value, i) => renameSync(i === 0 ? FILES.moving : join(SITE, `content/docs/g000/moved-${i - 1}.md`), join(SITE, `content/docs/g000/moved-${i}.md`)),
		shown: `(document.querySelector('nav a[href*="/moved-"]')?.getAttribute("href").match(/moved-(\\d+)/)?.[1])`,
	},
	config: {
		save: (value) => writeFileSync(FILES.config, `export default { title: "Bench ${value}" };\n`),
		shown: `document.title.split("Bench ")[1]`,
	},
};

const component = (value: string) => `export default function Probe() {\n\treturn <span id="component">{"${value}"}</span>;\n}\n`;
const script = (value: string) =>
	`import { behavior } from "pancakemd/client";\nexport default behavior("#component", (element) => {\n\telement.dataset.script = "${value}";\n});\n`;
const variables = (value: string) => `probe: value-${value}\n${readFileSync(join(ROOT, "examples/kitchen-sink/variables.yml"), "utf8")}`;

function reset(): void {
	writeFileSync(FILES.page, PROBE_PAGE);
	writeFileSync(FILES.component, component("0"));
	writeFileSync(FILES.style, ":root { --probe: 0; }\n");
	writeFileSync(FILES.script, script("0"));
	writeFileSync(FILES.config, 'export default { title: "Bench 0" };\n');
	writeFileSync(FILES.variables, variables("0"));
	for (let i = 0; i < 100; i++) {
		rmSync(FILES.extra(i), { force: true });
		rmSync(join(SITE, `content/docs/g000/moved-${i}.md`), { force: true });
	}
	writeFileSync(FILES.moving, "---\ntitle: Moving\n---\n\nHello.\n");
}

/** The components of the site get the parts of the version that runs, as they do when it is installed. */
function install(tree: string): void {
	const modules = join(SITE, "node_modules");
	rmSync(modules, { recursive: true, force: true });
	mkdirSync(modules);
	symlinkSync(join(tree, "packages/pancakemd"), join(modules, "pancakemd"), "junction");
}

type Sample = Record<string, number[]>;

const now = () => performance.timeOrigin + performance.now();

/** Tells when a value is on the screen, also after a reload of the page. */
async function eyes(page: Page) {
	let look: ((value: string, at: number) => void) | undefined;
	let told = Number.NaN;
	await page.exposeFunction("probeSaw", (value: string, at: number) => look?.(value, at));
	await page.exposeFunction("probeTold", (at: number) => {
		told = Number.isNaN(told) ? at : told;
	});
	await page.addInitScript(() => {
		const all = window as unknown as { probe?: string; probeSaw(value: string, at: number): void; probeTold(at: number): void };
		window.WebSocket = class extends WebSocket {
			constructor(address: string | URL) {
				super(address);
				this.addEventListener("message", ({ data }) => data.startsWith('{"type":"saved"') || all.probeTold(performance.timeOrigin + performance.now()));
			}
		};
		let last: string | undefined;
		const check = () => {
			const source = sessionStorage.getItem("probe");
			try {
				const value = source ? (0, eval)(source) : undefined;
				if (value !== undefined && value !== last) {
					last = value;
					all.probeSaw(value, performance.timeOrigin + performance.now());
				}
			} catch {}
			requestAnimationFrame(check);
		};
		requestAnimationFrame(check);
	});
	return {
		watch: (source: string) => page.evaluate((text) => sessionStorage.setItem("probe", text), source),
		see: (wanted: string) =>
			new Promise<{ told: number; shown: number }>((done, fail) => {
				const timer = setTimeout(() => fail(new Error(`the page never showed ${wanted}`)), PATIENCE);
				told = Number.NaN;
				look = (value, shown) => {
					if (value === wanted) {
						clearTimeout(timer);
						done({ told, shown });
					}
				};
			}),
	};
}

/** When the page was on the screen, which can be a moment after it has loaded. */
function firstPaint(page: Page): Promise<number> {
	return page.evaluate(
		() =>
			new Promise<number>((done) => {
				const observer = new PerformanceObserver((list) => {
					const [paint] = list.getEntriesByName("first-contentful-paint");
					if (paint) {
						observer.disconnect();
						done(performance.timeOrigin + paint.startTime);
					}
				});
				observer.observe({ type: "paint", buffered: true });
			}),
	);
}

interface Settings {
	runs: number;
	pause: number;
	kinds: string[];
}

async function session(tree: string, { runs, pause, kinds }: Settings): Promise<Sample> {
	reset();
	install(tree);
	const sample: Sample = {};
	const note = (name: string, value: number) => (sample[name] ??= []).push(value);
	const started = now();
	const server = Bun.spawn(["bun", join(tree, "packages/pancakemd/src/cli.ts"), "dev", "--port", String(PORT)], { cwd: SITE, stdout: "pipe", stderr: "inherit" });
	const url = `http://localhost:${PORT}`;
	const reader = server.stdout.getReader();
	let output = "";
	while (!output.includes(url)) {
		const { value, done } = await reader.read();
		if (done) {
			throw new Error(`dev stopped:\n${output}`);
		}
		output += new TextDecoder().decode(value);
	}
	note("start: address shown", now() - started);
	void (async () => {
		while (!(await reader.read()).done);
	})();
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
		const { watch, see } = await eyes(page);
		const opened = now();
		await page.goto(`${url}${ROUTE}`, { waitUntil: "load" });
		note("start: first page on screen", (await firstPaint(page)) - opened);
		await page.goto(`${url}/docs/g000/`, { waitUntil: "load" });
		const again = now();
		await page.goto(`${url}${ROUTE}`, { waitUntil: "load" });
		note("open another page", (await firstPaint(page)) - again);
		await Bun.sleep(pause);
		for (const kind of kinds) {
			const edit = EDITS[kind] as Edit;
			await watch(edit.shown);
			for (let i = 0; i < runs; i++) {
				const value = kind === "rename" ? String(i) : `${kind}${i + 1}`;
				const seen = see(value);
				const saved = now();
				edit.save(value, i);
				const { told, shown } = await seen;
				note(`save: ${kind}`, shown - saved);
				note(`until the browser knows: ${kind}`, told - saved);
				await Bun.sleep(pause);
			}
		}
		note("memory, MB", memory(server.pid));
	} finally {
		await browser.close();
		server.kill();
		await server.exited;
	}
	return sample;
}

function memory(pid: number): number {
	try {
		return Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1]) / 1024;
	} catch {
		return Number.NaN;
	}
}

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		against: { type: "string" },
		rounds: { type: "string" },
		runs: { type: "string", default: "8" },
		pause: { type: "string", default: "400" },
		only: { type: "string" },
		help: { type: "boolean" },
	},
});
const pages = Number(positionals[0] ?? 1000);
const rounds = Number(values.rounds ?? (values.against ? 3 : 1));
const kinds = values.only?.split(",") ?? Object.keys(EDITS);
if (values.help || !(pages > 0) || !(rounds > 0) || kinds.some((kind) => kind && !(kind in EDITS))) {
	console.log(HELP);
	process.exit(values.help ? 0 : 1);
}
const trees = [...(values.against ? [resolve(values.against)] : []), ROOT];
generate(SITE, pages);
mkdirSync(join(SITE, "components"), { recursive: true });
const settings: Settings = { runs: Number(values.runs), pause: Number(values.pause), kinds: kinds.filter(Boolean) };
const samples = trees.map((): Sample => ({}));
for (let round = 0; round < rounds; round++) {
	const order = trees.map((_, i) => i);
	for (const i of round % 2 === 0 ? order : order.reverse()) {
		for (const [name, found] of Object.entries(await session(trees[i] ?? ROOT, settings))) {
			((samples[i] as Sample)[name] ??= []).push(...found);
		}
	}
}
reset();
console.log(`${pages} pages, ${rounds} start${rounds === 1 ? "" : "s"}, ${settings.runs} edits of each kind per start\n`);
console.log(`| | ${trees.map((tree) => (tree === ROOT ? "This version" : "Other")).join(" | ")}${trees.length > 1 ? " | Change" : ""} |\n|${" --- |".repeat(trees.length + (trees.length > 1 ? 2 : 1))}`);
const names = Object.keys(samples.at(-1) ?? {});
for (const name of [...names.filter((name) => !name.startsWith("until")), ...names.filter((name) => name.startsWith("until"))]) {
	const found = samples.map((sample) => median(sample[name] ?? []));
	const change = found.length > 1 ? ` | ${(((found[1] ?? 0) / (found[0] ?? 1) - 1) * 100).toFixed(0)}%` : "";
	console.log(`| ${name} | ${found.map((value) => value.toFixed(value < 100 ? 1 : 0)).join(" | ")}${change} |`);
}
