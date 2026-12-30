import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pancakemd } from "./program";

/** Milliseconds, except for the sizes, which are gzipped bytes. */
export interface Sample {
	build: number;
	ready: number;
	firstPage: number;
	contentNotify: number;
	contentFresh: number;
	componentNotify: number;
	componentFresh: number;
	cssText: number;
	cssMost: number;
	cssAll: number;
	jsText: number;
	jsMost: number;
	jsAll: number;
}

const CONTENT_EDITS = 15;
const COMPONENT_EDITS = 7;
const PAUSE = 30;
const STYLESHEET = /<link rel="stylesheet" href="\/_pancakemd\/([^"]+)"/g;
/** Styles in the page itself, by name. */
const STYLE = /<style data-pc-css="([^"]+)">([\s\S]*?)<\/style>/g;
const SCRIPT = /<script type="module" src="\/_pancakemd\/([^"]+)"/g;
const PAGE = "docs/g000/p0000";

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function coldBuild(tree: string, site: string): Promise<number> {
	const command = [...pancakemd(tree), "build"];
	const started = performance.now();
	const proc = Bun.spawn(command, { cwd: site, stdout: "pipe", stderr: "pipe" });
	const [output, errors, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (code !== 0) {
		throw new Error(`build failed:\n${output}\n${errors}`);
	}
	return performance.now() - started;
}

function gzipped(site: string, extension: string): number {
	const assets = join(site, "dist/_pancakemd");
	return readdirSync(assets, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(extension))
		.reduce((sum, file) => sum + Bun.gzipSync(readFileSync(join(assets, file))).length, 0);
}

/** Everything the scripts of a page load, including the files that they import. */
function pageScripts(site: string, page: string): number {
	const html = readFileSync(join(site, "dist", page), "utf8");
	return withImports(site, [...html.matchAll(SCRIPT)].map((match) => match[1] ?? ""));
}

function withImports(site: string, scripts: string[]): number {
	const files = new Set(scripts);
	let total = 0;
	for (const file of files) {
		const code = readFileSync(join(site, "dist/_pancakemd", file), "utf8");
		total += Bun.gzipSync(code).length;
		for (const [, name] of code.matchAll(/(?:from|import)\s*"\.\/([^"]+)"/g)) {
			files.add(join(dirname(file), name ?? ""));
		}
	}
	return total;
}

function pageStyles(site: string, page: string): number {
	const html = readFileSync(join(site, "dist", page), "utf8");
	const inside = Bun.gzipSync(Array.from(html.matchAll(STYLE), ([, , css]) => css).join("")).length;
	const files = [...html.matchAll(STYLESHEET)];
	return files.length === 0 ? inside : files.reduce((sum, match) => sum + Bun.gzipSync(readFileSync(join(site, "dist/_pancakemd", match[1] ?? ""))).length, 0);
}

/** The heaviest page. Pages share their files, so each set of files is measured once. */
function most(site: string, files: RegExp, size: (site: string, page: string) => number): number {
	const dist = join(site, "dist");
	const sets = new Map<string, string>();
	for (const file of readdirSync(dist, { recursive: true, encoding: "utf8" })) {
		if (file.endsWith(".html")) {
			sets.set(Array.from(readFileSync(join(dist, file), "utf8").matchAll(files), ([, name]) => name).join(), file);
		}
	}
	return Math.max(...[...sets.values()].map((page) => size(site, page)));
}

async function edits(url: string, page: string, file: string, runs: number, edit: (text: string, i: number) => string, shows?: (i: number) => string) {
	const socket = new WebSocket(`${url.replace("http", "ws")}__pancakemd/live`);
	await new Promise((resolve) => (socket.onopen = resolve));
	// As a browser does: the server sends a changed component only to tabs that said which page they show.
	const opened = await (await fetch(`${url}${page}/`)).text();
	const { version, assets } = JSON.parse(/id="pc-dev">(.*?)<\/script>/.exec(opened)?.[1] ?? "{}");
	socket.send(JSON.stringify({ path: `/${page}/`, version, assets }));
	const original = readFileSync(file, "utf8");
	const notify: number[] = [];
	const fresh: number[] = [];
	for (let i = 0; i < runs; i++) {
		const started = performance.now();
		const message = new Promise<number>((resolve) => (socket.onmessage = () => resolve(performance.now())));
		writeFileSync(file, edit(original, i));
		notify.push((await message) - started);
		const html = await (await fetch(`${url}${page}/`)).text();
		fresh.push(performance.now() - started);
		if (shows && !html.includes(shows(i))) {
			throw new Error("dev server served a stale page");
		}
		await Bun.sleep(PAUSE);
	}
	writeFileSync(file, original);
	await Bun.sleep(PAUSE);
	socket.close();
	return { notify: median(notify), fresh: median(fresh) };
}

/** Measures the pancakemd package in `tree` on the site in `site`. Runs in its own process, see run.ts. */
async function measure(tree: string, site: string, port: number): Promise<Sample> {
	const source = join(tree, "packages/pancakemd/src");
	const build = await coldBuild(tree, site);
	const { dev } = await import(join(source, "api.ts"));
	const started = performance.now();
	const server = await dev(site, { port, quiet: true });
	const ready = performance.now() - started;
	const first = performance.now();
	await (await fetch(`${server.url}${PAGE}/`)).text();
	const firstPage = performance.now() - first;
	const content = await edits(
		server.url,
		PAGE,
		join(site, `content/${PAGE}.mdx`),
		CONTENT_EDITS,
		(text, i) => `${text}\n\nEdit ${i}\n`,
		(i) => `Edit ${i}`,
	);
	const component = await edits(
		server.url,
		"docs/probe",
		join(site, "components/Probe.tsx"),
		COMPONENT_EDITS,
		(text, i) => text.replace("null", `"edit ${i}"`),
		(i) => `edit ${i}`,
	);
	await server.stop();
	return {
		build,
		ready,
		firstPage,
		contentNotify: content.notify,
		contentFresh: content.fresh,
		componentNotify: component.notify,
		componentFresh: component.fresh,
		cssText: pageStyles(site, "index.html"),
		cssMost: Math.max(most(site, STYLESHEET, pageStyles), most(site, STYLE, pageStyles)),
		cssAll: gzipped(site, ".css"),
		jsText: pageScripts(site, "index.html"),
		jsMost: most(site, SCRIPT, pageScripts),
		jsAll: gzipped(site, ".js"),
	};
}

if (import.meta.main) {
	const [tree, site, port] = process.argv.slice(2) as [string, string, string];
	const sample = await measure(tree, site, Number(port));
	process.stdout.write(`\n${JSON.stringify(sample)}\n`);
	process.exit(0);
}
