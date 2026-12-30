import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterAll } from "bun:test";
import { type BuildReport, build, type DevServer, dev } from "pancakemd/api";

const TMP = join(import.meta.dir, "../.tmp");
const PACKAGE = join(import.meta.dir, "../../packages/pancakemd");
const created: string[] = [];
const servers: DevServer[] = [];

export interface TestSite {
	root: string;
	write(file: string, text: string): void;
	/** Removes a file or a folder. */
	remove(path: string): void;
	read(file: string): Promise<string>;
	/** Builds the site and returns the report. */
	build(): Promise<BuildReport>;
	/** A file from the last build, such as `out("index.html")`. Of the styles in a page only the names are left. */
	out(file: string): string;
	/** The same file with everything in it. */
	whole(file: string): string;
	/** The styles or the script from the last build, whose names have a hash. */
	asset(name: "style" | "client"): string;
	/** Names of the script files from the last build. */
	scripts(): string[];
	/** The code of all scripts from the last build. */
	scriptText(): string;
	/** Starts the dev server; it stops by itself after the test file. */
	dev(): Promise<DevServer>;
}

/** A small site in a new folder with pancakemd in its node_modules, like a user's project. Removed after the test file. */
export function testSite(files: Record<string, string>): TestSite {
	mkdirSync(TMP, { recursive: true });
	const root = mkdtempSync(join(TMP, "site-"));
	created.push(root);
	mkdirSync(join(root, "node_modules"));
	symlinkSync(PACKAGE, join(root, "node_modules/pancakemd"), "junction");
	const write = (file: string, text: string) => {
		mkdirSync(dirname(join(root, file)), { recursive: true });
		writeFileSync(join(root, file), text);
	};
	for (const [file, text] of Object.entries(files)) {
		write(file, text);
	}
	return {
		root,
		write,
		remove: (path) => rmSync(join(root, path), { recursive: true }),
		read: (file) => Bun.file(join(root, file)).text(),
		build: () => build(root, { quiet: true, workers: 1 }),
		out: (file) => readFileSync(join(root, "dist", file), "utf8").replace(/(<style data-pc-css="[^"]+">)[\s\S]*?(?=<\/style>)/g, "$1"),
		whole: (file) => readFileSync(join(root, "dist", file), "utf8"),
		asset: (name) => {
			const dir = join(root, "dist/_pancakemd/assets");
			const file = readdirSync(dir, { recursive: true, encoding: "utf8" }).find((entry) => basename(entry).startsWith(`${name}.`));
			return readFileSync(join(dir, file ?? name), "utf8");
		},
		scripts: () => {
			const files = readdirSync(join(root, "dist/_pancakemd/assets"), { recursive: true, encoding: "utf8" });
			return files.filter((file) => file.endsWith(".js")).map((file) => basename(file));
		},
		scriptText: () => {
			const dir = join(root, "dist/_pancakemd/assets");
			const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".js"));
			return files.map((file) => readFileSync(join(dir, file), "utf8")).join("\n");
		},
		dev: async () => {
			const server = await dev(root, { quiet: true, port: await freePort() });
			servers.push(server);
			return server;
		},
	};
}

export function page(body: string, title = "Home"): string {
	return `---\ntitle: ${title}\n---\n\n${body}\n`;
}

/** Fetches a dev page again and again until it contains the text, or fails after the timeout. */
export async function eventually(url: string, text: string, timeout = 5000): Promise<string> {
	const deadline = performance.now() + timeout;
	let html = "";
	while (performance.now() < deadline) {
		html = await (await fetch(url)).text();
		if (html.includes(text)) {
			return html;
		}
		await Bun.sleep(20);
	}
	throw new Error(`${url} never contained "${text}". Last answer:\n${html.slice(0, 2000)}`);
}

async function freePort(): Promise<number> {
	const probe = Bun.serve({ port: 0, fetch: () => new Response() });
	const port = probe.port as number;
	await probe.stop(true);
	return port;
}

afterAll(async () => {
	await Promise.all(servers.splice(0).map((server) => server.stop()));
	for (const root of created.splice(0)) {
		rmSync(root, { recursive: true, force: true });
	}
});
