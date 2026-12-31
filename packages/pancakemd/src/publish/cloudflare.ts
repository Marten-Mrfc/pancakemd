import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { WorkerSite } from "../cloudflare/site";
import { serverName } from "../cloudflare/mcp";
import type { ResolvedConfig } from "../config";
import { VERSION } from "../log";
import { CURRENT, WITH_HANDSHAKE } from "../mcp/protocol";
import { ownModules } from "../own-modules";
import { PACKAGE } from "../package-dir";
import { displayPath, slashes } from "../paths";
import type { CloudflareSetup } from "./cloudflare-setup";
import { REDIRECT_LINES } from "./hosts";

/** In the project, because Wrangler looks for its own files there. */
const FOLDER = ".wrangler/pancakemd";
const DEPLOY = ".wrangler/deploy/config.json";
const OWN_SETTINGS = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"];
/** Cloudflare changes how Workers behave by date. This is the one that ours was tried with. */
const TRIED = "2026-12-01";
const VIDEOS = ["mp4", "webm"];

/** Tells an assistant how to connect to the MCP server, before it does. */
export function serverCard({ title, site, base, cloudflare }: ResolvedConfig): object | undefined {
	if (!site || !cloudflare?.mcp) {
		return undefined;
	}
	const about = `Search and read the documentation of ${title}`;
	return {
		$schema: "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
		name: serverName(new URL(site).hostname),
		version: VERSION,
		title: title.slice(0, 100),
		description: about.length > 100 ? "Search and read the documentation" : about,
		websiteUrl: `${site}${base}`,
		remotes: [{ type: "streamable-http", url: `${site}${cloudflare.mcp}`, supportedProtocolVersions: [CURRENT, ...WITH_HANDSHAKE] }],
	};
}

/**
 * Makes the site ready for `wrangler deploy`: the settings, the code for what files alone cannot do, and in the output a
 * lasting redirect for each page. `redirects` is what `_redirects` holds without those. Gives notes for the writer.
 */
export async function writeCloudflare(config: ResolvedConfig, redirects: string): Promise<string[]> {
	const { cloudflare, root, out, title, base } = config;
	if (!cloudflare) {
		return [];
	}
	const files = readdirSync(out, { recursive: true, encoding: "utf8" }).map(slashes);
	await Bun.write(join(out, "_redirects"), withPages(redirects, files, base));
	await copyFolderPages(out, files);

	const { mcp, search, feedback } = cloudflare;
	const videos = VIDEOS.filter((type) => files.some((file) => file.endsWith(`.${type}`))).map((type) => `/*.${type}`);
	const routes = [...[search, mcp, mcp && `${mcp}/server-card`, feedback].filter((path) => path !== undefined), ...videos];
	const target = join(root, FOLDER);
	rmSync(target, { recursive: true, force: true });
	if (routes.length > 0) {
		await Bun.write(join(target, "worker.js"), await workerCode({ title, base, version: VERSION, mcp, search, feedback, card: serverCard(config) }));
	}
	await Bun.write(join(target, "wrangler.json"), `${JSON.stringify(wranglerSettings(cloudflare, slashes(relative(target, out)), base, routes), null, "\t")}\n`);

	const own = settingsAround(root);
	if (!own) {
		await Bun.write(join(root, DEPLOY), `${JSON.stringify({ configPath: "../pancakemd/wrangler.json" })}\n`);
		return [];
	}
	// Wrangler stops when it finds both.
	rmSync(join(root, DEPLOY), { force: true });
	const isUsed = readFileSync(own, "utf8").includes(`${FOLDER}/worker.js`);
	return isUsed ? [] : [`Wrangler would use ${displayPath(own)}. To publish this site with what "cloudflare" adds, run npx wrangler deploy --config ${displayPath(join(target, "wrangler.json"))}`];
}

/** The settings that Wrangler finds, in the project or in a folder around it. */
function settingsAround(folder: string): string | undefined {
	const own = OWN_SETTINGS.map((name) => join(folder, name)).find(existsSync);
	return own ?? (dirname(folder) === folder ? undefined : settingsAround(dirname(folder)));
}

export function wranglerSettings({ name, domain, feedback }: CloudflareSetup, directory: string, base: string, routes: string[]): object {
	return {
		name,
		compatibility_date: TRIED,
		...(routes.length > 0 ? { main: "worker.js", no_bundle: true } : {}),
		...(domain ? { routes: [{ pattern: domain, custom_domain: true }] } : {}),
		workers_dev: !domain,
		preview_urls: false,
		assets: {
			directory,
			not_found_handling: "404-page",
			...(base === "/" ? {} : { base_path: base.slice(0, -1) }),
			...(routes.length > 0 ? { binding: "ASSETS", run_worker_first: routes } : {}),
		},
		...(feedback
			? {
					d1_databases: [{ binding: "FEEDBACK", database_name: `${name}-feedback` }],
					ratelimits: [{ name: "FEEDBACK_LIMIT", namespace_id: String(Bun.hash.crc32(name)), simple: { limit: 10, period: 60 } }],
				}
			: {}),
	};
}

/** Cloudflare forwards `/page` to `/page/` for the time being (307). Search engines like to hear that it is for good. */
export function withPages(redirects: string, files: string[], base: string): string {
	const own = redirects.split("\n").filter((line) => line.trim());
	const taken = new Set(own.map((line) => line.trim().split(/\s+/)[0]));
	const pages = files
		.filter((file) => file.endsWith("/index.html"))
		.map((file) => encodeURI(base + file.slice(0, -"/index.html".length)))
		.filter((path) => !taken.has(path))
		.sort()
		.map((path) => `${path} ${path}/ 301`);
	// The first line that fits an address counts, so those of the writer stay in front, except for one that takes everything.
	const open = own.filter((line) => /^\S*[*:]/.test(line.replace(/^https?:/, "")));
	const plain = own.filter((line) => !open.includes(line));
	return [...plain, ...pages.slice(0, Math.max(0, REDIRECT_LINES - plain.length)), ...open].map((line) => `${line}\n`).join("");
}

/** A rule at Cloudflare can give `/page.md` to who asks for Markdown at `/page/`, so the page of a folder needs that name too. */
async function copyFolderPages(out: string, files: string[]): Promise<void> {
	const all = new Set(files);
	const copies = files.filter((file) => file.endsWith("/index.md")).map((file) => [file, `${file.slice(0, -"/index.md".length)}.md`] as const);
	await Promise.all(copies.filter(([, copy]) => !all.has(copy)).map(([file, copy]) => copyFile(join(out, file), join(out, copy))));
}

async function workerCode(site: WorkerSite): Promise<string> {
	const result = await Bun.build({
		entrypoints: [join(PACKAGE, "src/cloudflare/worker.ts")],
		define: { SITE: JSON.stringify(site) },
		plugins: [ownModules],
		target: "browser",
		format: "esm",
		minify: true,
		throw: false,
	});
	const [file] = result.outputs;
	if (!result.success || !file) {
		throw new Error(`the Worker for Cloudflare could not be built\n${result.logs.map(String).join("\n")}`);
	}
	return file.text();
}
