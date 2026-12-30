/**
 * One long session of `pancakemd dev` with random edits. After each edit the pages have to be the same as those of a dev
 * server that starts then, and a tab that stays open has to show the same as a new one. The same seed gives the same edits.
 * Every third seed has a site in two languages.
 *
 *   bun tests/soak.ts [steps] [seed] [--no-browser] [--package <folder of an installed or packed pancakemd>]
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Page, chromium } from "@playwright/test";

const ROOT = join(import.meta.dir, "..");
const { positionals, values: options } = parseArgs({ allowPositionals: true, options: { "no-browser": { type: "boolean" }, package: { type: "string" } } });
const PACKAGE = resolve(options.package ?? join(ROOT, "packages/pancakemd"));
const COMMAND = options.package ? ["node", join(PACKAGE, "bin/pancakemd.cjs")] : [process.execPath, join(PACKAGE, "src/cli.ts")];
const [steps = 60, seed = 1] = positionals.map(Number);
const PORT = 4600 + (seed % 100) * 2;
/** Stops after this many differences, because one mistake mostly gives more of them. */
const ENOUGH = 3;
const SITE = mkdtempSync(join(tmpdir(), `pancakemd-soak-${seed}-`));

cpSync(join(ROOT, "examples/kitchen-sink"), SITE, { recursive: true, filter: (path) => !/node_modules|dist/.test(relative(ROOT, path)) });
mkdirSync(join(SITE, "node_modules"));
symlinkSync(PACKAGE, join(SITE, "node_modules/pancakemd"), "junction");

let state = BigInt(seed) * 0x9e3779b97f4a7c15n + 1n;
/** A whole number below `limit`. */
function random(limit: number): number {
	state = BigInt.asUintN(64, state * 6364136223846793005n + 1442695040888963407n);
	return Number((state >> 33n) % BigInt(limit));
}
const pick = <T>(list: T[]): T => list[random(list.length)] as T;

/** Paths in the site have forward slashes. */
const walk = (folder: string): string[] =>
	readdirSync(join(SITE, folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));
const pages = () => walk("content").filter((file) => /\.mdx?$/.test(file)).sort();
const read = (file: string) => readFileSync(join(SITE, file), "utf8");
const has = (file: string) => existsSync(join(SITE, file));
function write(file: string, text: string): void {
	mkdirSync(dirname(join(SITE, file)), { recursive: true });
	writeFileSync(join(SITE, file), text);
}
function move(from: string, to: string): void {
	mkdirSync(dirname(join(SITE, to)), { recursive: true });
	renameSync(join(SITE, from), join(SITE, to));
}

const hasLanguages = seed % 3 === 0;
if (hasLanguages) {
	write("pancakemd.config.ts", read("pancakemd.config.ts").replace("site:", 'languages: ["en", "nl"],\n\tsite:'));
	for (const file of pages().filter(() => random(3) === 0)) {
		write(file.replace("content/", "content/nl/"), read(file).replace(/^title: /m, "title: NL "));
	}
}

const TEXTS = pages().map(read);
const PARTS = [
	"A new paragraph with **bold** and `code`.",
	"## New part\n\nText.",
	":::note\nA note.\n:::",
	"| a | b |\n| - | - |\n| 1 | 2 |",
	"- one\n- two",
	"```ts\nconst a = 1;\n```",
	":term[Fade] and [a link](/blocks/cards/)",
	"![x](/images/lamp.png)",
	":::only{os=windows}\nFor Windows.\n:::",
	'<Tabs>\n<Tab label="One">First.</Tab>\n<Tab label="Two">Second.</Tab>\n</Tabs>',
];
const OVERRIDES = ["Footer", "Pager", "Aside", "Card", "Breadcrumbs", "Header", "PageTitle", "Toc", "Sidebar", "Badge", "Tabs", "Code"];
const CONFIG = read("pancakemd.config.ts");
const CONFIGS = [
	CONFIG,
	CONFIG.replace('title: "Kitchen sink"', 'title: "Other name"'),
	CONFIG.replace("links: [", 'nav: { blocks: ["aside", "..."] }, links: ['),
	CONFIG.replace('text: "Lantern is', 'text: "Lamp is'),
	CONFIG.replace("socialImages: true", "socialImages: false"),
];
/** The page of the tab that stays open. */
let shown = pick(pages());
const others = () => pages().filter((file) => file !== shown);
const own = () => `export default ({ children }) => <div class="mine-${random(50)}">{children}</div>;\n`;

/** Writes something that does not work, and repairs it a moment later. */
async function spoil(file: string, broken: string, repaired = has(file) ? read(file) : undefined): Promise<string> {
	write(file, broken);
	await Bun.sleep(random(3) * 100);
	repaired === undefined ? rmSync(join(SITE, file)) : write(file, repaired);
	return `spoil ${file}`;
}

const EDITS: Record<string, () => string | Promise<string>> = {
	text() {
		const file = pick(pages());
		const parts = read(file).split("\n\n");
		parts.splice(1 + random(parts.length), random(2), pick(PARTS));
		write(file, parts.join("\n\n"));
		return `text ${file}`;
	},
	shown() {
		const text = read(shown);
		const ways = [
			() => `${text}\n\nMore ${random(1000)}.\n`,
			() => text.replace("\n\n", `\n\nInserted ${random(1000)}.\n\n`),
			() => text.replace(/^title: .*$/m, `title: Title ${random(1000)}`),
			() => text.split("\n\n").slice(0, -1).join("\n\n"),
			() => `${text}\n\n${pick(PARTS)}\n`,
		];
		write(shown, pick(ways)());
		return `shown ${shown}`;
	},
	swap() {
		const file = pick(pages());
		write(file, pick(TEXTS));
		return `swap ${file}`;
	},
	title() {
		const file = pick(pages());
		write(file, read(file).replace(/^title: .*$/m, `title: Title ${random(1000)}`));
		return `title ${file}`;
	},
	add() {
		const file = `content/${pick(["blocks", "layout", "new", "blog", "glossary", "layout/deep", ...(hasLanguages ? ["nl/blocks", "nl/new", "nl/blog"] : [])])}/x${random(6)}.md`;
		write(file, pick(TEXTS));
		return `add ${file}`;
	},
	remove() {
		const file = pick(others());
		pages().length > 20 && rmSync(join(SITE, file));
		return `remove ${file}`;
	},
	rename() {
		const file = pick(others());
		const to = `content/${pick(["blocks", "layout", "blog", "new"])}/r${random(9)}.md`;
		to === shown || move(file, to);
		return `rename ${file} ${to}`;
	},
	folder() {
		const places = ["content/layout/deep", "content/interactive/deep"] as const;
		const [from, to] = has(places[0]) ? places : ([places[1], places[0]] as const);
		has(from) && !has(to) && !shown.startsWith(from) && move(from, to);
		return `folder ${from} ${to}`;
	},
	many() {
		const files = Array.from({ length: 12 }, () => pick(pages()));
		files.forEach((file) => write(file, pick(TEXTS)));
		return `many ${files.join(" ")}`;
	},
	override() {
		const name = pick(OVERRIDES);
		const code = readFileSync(join(PACKAGE, "theme", `${name}.tsx`), "utf8");
		const from = join(PACKAGE, "theme").replaceAll("\\", "/");
		write(`components/${name}.tsx`, code.replace(/from "\.\//g, `from "${from}/`).replace('class="pc-', `class="mine-${random(100)} pc-`));
		return `override ${name}`;
	},
	restore() {
		const name = pick(OVERRIDES);
		rmSync(join(SITE, `components/${name}.tsx`), { force: true });
		return `restore ${name}`;
	},
	data() {
		const file = `content/data/${pick(["authors", "tags"])}.yml`;
		write(file, read(file).replace(/(name|label|description): .*/, `$1: Named ${random(99)}`));
		return `data ${file}`;
	},
	component() {
		write("components/Mine.tsx", own());
		return "component";
	},
	use() {
		const file = pick(pages());
		write(file, `${read(file)}\n\n<Mine>Inside</Mine>\n`);
		return `use ${file}`;
	},
	style() {
		write("components/own.css", `.x { color: rgb(${random(255)}, 0, 0); }\n`);
		return "style";
	},
	variables() {
		write("variables.yml", read("variables.yml").replace(/^(\w+): .*$/m, `$1: value ${random(99)}`));
		return "variables";
	},
	config() {
		const index = random(CONFIGS.length);
		write("pancakemd.config.ts", CONFIGS[index] ?? CONFIG);
		return `config ${index}`;
	},
	brokenComponent: () => spoil("components/Mine.tsx", pick(["export default (", "export default () => { throw new Error('no'); };"]), own()),
	brokenOverride: () => spoil("components/Footer.tsx", pick(["export default (", "export default () => nope.x;", "export const a = 1;", ""])),
	brokenStyle: () => spoil("components/own.css", pick([".x { color: ", "}}}", "@import 'nope.css';", ""])),
	brokenScript: () => spoil("components/Mine.client.ts", "import x from './nope'; (", "export {};\n"),
	brokenConfig: () => spoil("pancakemd.config.ts", pick(["export default {", "throw new Error('x')", "export default { title: 3 }", ""])),
	brokenVariables: () => spoil("variables.yml", "a: [1,\n b: }"),
	brokenPage: () => spoil(pick(pages()), pick(["---\ntitle: [\n---\n", "", "<Tabs>\n<Tab", ":::steps\n:::tabs", "---", "\u0000\u0001", "{{nope}}"])),
};
/** What a writer does most comes most. */
const KINDS = [...Object.keys(EDITS), "text", "shown", "shown", "shown"];

async function startDev(port: number) {
	const server = Bun.spawn([...COMMAND, "dev", "--port", String(port)], { cwd: SITE, stdout: "pipe", stderr: "ignore" });
	const reader = server.stdout.getReader();
	let output = "";
	while (!output.includes(`localhost:${port}`)) {
		const { value, done } = await reader.read();
		if (done) {
			throw new Error(`dev stopped:\n${output}`);
		}
		output += new TextDecoder().decode(value);
	}
	void (async () => {
		while (!(await reader.read()).done);
	})();
	return server;
}

/** Pages without a file. */
const MADE = ["/blog/authors/ada/", "/blog/authors/", "/blog/tags/release/", "/blog/tags/", "/blog/archive/", "/lamp-api/"];

const addressOf = (file: string) => {
	if (file.startsWith("/")) {
		return file;
	}
	const path = file.replace(/^content\//, "").replace(/\.mdx?$/, "").replace(/(^|\/)index$/, "$1");
	return `/${path}${path && !path.endsWith("/") ? "/" : ""}`;
};

/** Without what `dev` adds for itself. */
async function pageOf(port: number, file: string): Promise<string> {
	const html = await (await fetch(`http://localhost:${port}${addressOf(file)}`)).text();
	// A script has no version yet while it is being made, as in a fresh start.
	return html
		.replace(/<script type="application\/json" id="pc-dev">[\s\S]*?<\/script>/, "")
		.replace(/\.js\?v=\w+"/g, '.js"')
		.replaceAll(`localhost:${port}`, "localhost");
}

/** Without what depends on where the reader is on the page or on what plays. */
function contentOf(page: Page): Promise<string> {
	return page.evaluate(() => {
		const body = document.body.cloneNode(true) as HTMLElement;
		const moving = "#pc-dev, style, link, script, .pc-toc-now, .pc-spoiler-preview, .pc-video-time, .pc-video-seek";
		body.querySelectorAll(moving).forEach((element) => element.remove());
		for (const element of body.querySelectorAll("*")) {
			for (const name of ["style", "data-typing", "data-later", "data-playing", "data-active", "aria-valuetext", "inert", "hidden"]) {
				element.removeAttribute(name);
			}
		}
		body.querySelectorAll(".pc-replay-play").forEach((button) => button.removeAttribute("aria-label"));
		return body.innerHTML;
	});
}

const history: string[] = [];
let mistakes = 0;

function compare(what: string, file: string, found: string, wanted: string): boolean {
	if (found === wanted) {
		return true;
	}
	mistakes++;
	const at = [...found].findIndex((char, i) => char !== wanted[i]);
	const part = (text: string) => JSON.stringify(text.slice(Math.max(0, at - 80), at + 160));
	console.log(`\n${what} ${addressOf(file)} is different after step ${history.length}\n  found   ${part(found)}\n  wanted  ${part(wanted)}\n  edits   ${history.slice(-4).join("\n          ")}`);
	return false;
}

/** The newest version may still be on its way, so this waits for it. */
async function compareTabs(open: Page, fresh: Page): Promise<void> {
	await fresh.goto(`http://localhost:${PORT}${addressOf(shown)}`, { waitUntil: "load" });
	let found = "";
	let wanted = "";
	for (let i = 0; i < 50 && (found !== wanted || i === 0); i++) {
		await Bun.sleep(i === 0 ? 150 : 50);
		[found, wanted] = await Promise.all([contentOf(open), contentOf(fresh)]);
	}
	if (!compare("The open tab of", shown, found, wanted)) {
		await open.reload({ waitUntil: "load" });
	}
}

const dev = await startDev(PORT);
const browser = options["no-browser"] ? undefined : await chromium.launch();
const newTab = () => browser?.newPage({ viewport: { width: 1280, height: 900 } });
const tab = await newTab();
const scriptErrors = new Set<string>();
tab?.on("pageerror", (error) => scriptErrors.add(String(error)));
await tab?.goto(`http://localhost:${PORT}${addressOf(shown)}`, { waitUntil: "load" });
for (let step = 0; step < steps && mistakes < ENOUGH; step++) {
	history.push(await (EDITS[pick(KINDS)] as (typeof EDITS)[string])());
	await Bun.sleep(300);
	const fresh = await startDev(PORT + 1);
	for (const file of new Set([shown, pick(MADE), pick(MADE), ...Array.from({ length: 5 }, () => pick(pages()))])) {
		const [found = "", wanted = ""] = await Promise.all([PORT, PORT + 1].map((port) => pageOf(port, file)));
		if (!compare("The page", file, found, wanted)) {
			break;
		}
	}
	fresh.kill();
	await fresh.exited;
	const other = await newTab();
	if (tab && other) {
		await compareTabs(tab, other);
		await other.close();
	}
	if (random(8) === 0) {
		shown = pick(pages());
		await tab?.goto(`http://localhost:${PORT}${addressOf(shown)}`, { waitUntil: "load" });
	}
}
await browser?.close();
dev.kill();
await dev.exited;
rmSync(SITE, { recursive: true, force: true });
console.log(`seed ${seed}: ${history.length} edits, ${mistakes} differences${scriptErrors.size > 0 ? `, errors in the browser: ${[...scriptErrors].join("; ")}` : ""}`);
process.exit(mistakes + scriptErrors.size > 0 ? 1 : 0);
