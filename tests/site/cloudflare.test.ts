import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withPages, wranglerSettings } from "../../packages/pancakemd/src/publish/cloudflare";
import { page, testSite } from "../support/site";

type Worker = { fetch(request: Request, env: object): Promise<Response> };

const HOME = "https://docs.example.com";
const META = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} };
const site = (options: string, more: Record<string, string> = {}) =>
	testSite({
		"pancakemd.config.ts": `export default { title: "Lamp", site: "${HOME}", ${options} };\n`,
		"content/index.md": page('Hi. <video src="./clip.mp4"></video>'),
		"content/clip.mp4": "0123456789",
		"content/guide/index.md": page("All guides."),
		"content/guide/dimmer.md": page("Before you begin.\n\n## Wiring\n\nConnect the zebra cable first.\n\n## Care\n\nDust it.", "Dimmer"),
		...more,
	});

const settingsOf = (root: string) => JSON.parse(readFileSync(join(root, ".wrangler/pancakemd/wrangler.json"), "utf8"));

/** Static files as Cloudflare gives them. */
function assets(root: string, base = "/") {
	return {
		fetch: async (asked: Request | URL) => {
			const path = new URL(asked instanceof Request ? asked.url : asked).pathname.slice(base.length);
			const file = Bun.file(join(root, "dist", path.endsWith("/") ? `${path}index.html` : path));
			return (await file.exists()) ? new Response(file, { headers: { ETag: '"a"' } }) : new Response("<h1>404</h1>", { status: 404, headers: { "Content-Type": "text/html" } });
		},
	};
}

describe("a site with cloudflare: true", () => {
	const project = site("cloudflare: true");
	let worker: Worker;
	const ask = (path: string, init?: RequestInit) => worker.fetch(new Request(`${HOME}${path}`, init), { ASSETS: assets(project.root) });
	const rpc = (message: object, headers: Record<string, string> = {}) =>
		ask("/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", ...message }), headers: { "Content-Type": "application/json", ...headers } });
	beforeAll(async () => {
		await project.build();
		worker = (await import(join(project.root, ".wrangler/pancakemd/worker.js"))).default;
	});

	test("is ready for wrangler deploy, and pages go out without the Worker", () => {
		expect(JSON.parse(readFileSync(join(project.root, ".wrangler/deploy/config.json"), "utf8"))).toEqual({ configPath: "../pancakemd/wrangler.json" });
		const { name, main, assets } = settingsOf(project.root);
		expect([name, main, assets.directory]).toEqual(["lamp", "worker.js", "../../dist"]);
		expect(assets.run_worker_first).toEqual(["/.well-known/search", "/mcp", "/mcp/server-card", "/*.mp4"]);
	});

	test("every page has a lasting redirect, and the page of a folder a copy by its name", () => {
		expect(project.out("_redirects")).toBe("/guide /guide/ 301\n/guide/dimmer /guide/dimmer/ 301\n");
		expect(project.out("guide.md")).toBe(project.out("guide/index.md"));
	});

	test("pages and the catalog tell agents where to search", () => {
		expect(project.out("guide/index.html")).toContain(`<meta name="agent:endpoint" content="${HOME}/.well-known/search?q={query}">`);
		expect(JSON.parse(project.out("ard.json")).entries[1].url).toBe(`${HOME}/mcp/server-card`);
		expect(JSON.parse(project.out(".well-known/mcp/server-card.json")).remotes[0].url).toBe(`${HOME}/mcp`);
		expect(project.out("agent-skills/lamp-docs/SKILL.md")).toContain(`${HOME}/.well-known/search?q=`);
	});

	test("the search answers with the sections themselves", async () => {
		const response = await ask("/.well-known/search?q=zebra+cable");
		expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
		const text = await response.text();
		expect(text).toStartWith(`# Search results\n\n## ${HOME}/guide/dimmer/#wiring\n`);
		expect(text).toContain("Connect the zebra cable first.");
		expect(text).not.toContain("Dust it.");
		expect(await (await ask("/.well-known/search?q=xqzzyv")).text()).toBe("# Search results\n\nNo results found.\n");
		expect(await (await ask("/.well-known/search")).text()).toContain("## Usage");
	});

	test("the search takes QUERY, and refuses what it does not know", async () => {
		const query = (body: string, type: string) => ask("/.well-known/search", { method: "QUERY", body, headers: { "Content-Type": type } });
		expect(await (await query("zebra", "text/plain")).text()).toContain("#wiring");
		expect(await (await query('{"q":"zebra"}', "application/json")).text()).toContain("#wiring");
		expect((await query("{", "application/json")).status).toBe(400);
		expect((await query("x".repeat(70_000), "text/plain")).status).toBe(400);
		expect((await ask("/.well-known/search", { method: "POST", body: "zebra" })).status).toBe(405);
	});

	test("the MCP server answers clients with and without a handshake", async () => {
		const start = await (await rpc({ id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } })).json();
		expect(start.result.serverInfo.name).toBe("com.example.docs/docs");
		expect((await rpc({ method: "notifications/initialized" })).status).toBe(202);
		const params = { name: "read_page", arguments: { path: "/guide/dimmer/", section: "Care" }, _meta: META };
		const headers = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call", "Mcp-Name": "read_page" };
		const read = await (await rpc({ id: 2, method: "tools/call", params }, headers)).json();
		expect(read.result.content[0].text).toBe("## Care\n\nDust it.\n");
		expect((await rpc({ id: 3, method: "tools/call", params }, { ...headers, "Mcp-Name": "=?base64?cmVhZF9wYWdl?=" })).status).toBe(200);
	});

	test("the MCP server refuses headers that say something else than the message", async () => {
		const params = { name: "read_page", arguments: { path: "/" }, _meta: META };
		const headers = { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/call", "Mcp-Name": "search_docs" };
		const wrong = await rpc({ id: 1, method: "tools/call", params }, headers);
		expect(wrong.status).toBe(400);
		expect((await wrong.json()).error.code).toBe(-32020);
		expect((await rpc({ id: 1, method: "tools/call", params })).status).toBe(400);
		expect((await ask("/mcp", { method: "POST", body: "{" })).status).toBe(400);
		expect((await ask("/mcp")).status).toBe(405);
		expect((await ask("/mcp", { headers: { Accept: "text/html" } })).status).toBe(405);
	});

	test("a video comes in parts", async () => {
		const part = (range: string) => ask("/clip.mp4", { headers: { Range: range } });
		const first = await part("bytes=2-4");
		expect([first.status, first.headers.get("Content-Range"), await first.text()]).toEqual([206, "bytes 2-4/10", "234"]);
		expect(await (await part("bytes=-3")).text()).toBe("789");
		expect((await part("bytes=20-")).status).toBe(416);
		expect((await ask("/clip.mp4")).status).toBe(200);
	});
});

test("feedback is kept, only from pages of the site and not too often", async () => {
	const project = site('base: "/v1/", cloudflare: { name: "lamps", feedback: true, mcp: false, search: false }');
	await project.build();
	expect(project.out("guide/index.html")).toContain('action="/v1/_feedback"');
	expect(project.out("guide/index.html")).not.toContain("agent:endpoint");
	const { name, assets: files, d1_databases: databases } = settingsOf(project.root);
	expect([name, files.base_path, databases[0].database_name]).toEqual(["lamps", "/v1", "lamps-feedback"]);
	const worker: Worker = (await import(join(project.root, ".wrangler/pancakemd/worker.js"))).default;
	const kept: unknown[][] = [];
	let left = 3;
	const statement = { bind: (...values: unknown[]) => (kept.push(values), statement) };
	const env = { ASSETS: assets(project.root, "/v1/"), FEEDBACK: { prepare: () => statement, batch: async () => {} }, FEEDBACK_LIMIT: { limit: async () => ({ success: left-- > 0 }) } };
	const send = (body: string, headers: Record<string, string> = {}) =>
		worker.fetch(new Request(`${HOME}/v1/_feedback`, { method: "POST", body: new URLSearchParams(body), headers: { Origin: HOME, ...headers } }), env);
	expect((await send("page=/v1/guide/&helpful=yes&message=Nice", { Origin: "https://other.example" })).status).toBe(403);
	expect((await send("page=/v1/guide/&helpful=yes&message=Nice")).status).toBe(204);
	expect((await send("page=/v1/guide/&helpful=perhaps")).status).toBe(400);
	const form = await send("page=/v1/guide/&helpful=no", { "Sec-Fetch-Mode": "navigate" });
	expect([form.status, form.headers.get("Location")]).toEqual([303, `${HOME}/v1/guide/`]);
	expect((await send("page=/v1/guide/&helpful=yes")).status).toBe(429);
	expect(kept.map((values) => values.slice(1))).toEqual([
		["/v1/guide/", "yes", "Nice"],
		["/v1/guide/", "no", ""],
	]);
});

test("settings of the user stay in charge", async () => {
	const project = site("cloudflare: true", { "wrangler.jsonc": '{ "name": "mine" }' });
	await project.build();
	expect(existsSync(join(project.root, ".wrangler/deploy/config.json"))).toBe(false);
	expect(settingsOf(project.root).name).toBe("lamp");
});

test("a site without the option, or that refuses assistants, has none of it", async () => {
	const plain = site("llms: true");
	await plain.build();
	expect(existsSync(join(plain.root, ".wrangler"))).toBe(false);
	expect(existsSync(join(plain.root, "dist/_redirects"))).toBe(false);
	expect(plain.out("guide/index.html")).not.toContain("agent:");
	const closed = site('cloudflare: true, aiCrawlers: "refuse"');
	await closed.build();
	expect(settingsOf(closed.root).assets.run_worker_first).toEqual(["/*.mp4"]);
	expect(closed.out("guide/index.html")).not.toContain("agent:");
});

test("a domain of your own takes the place of the test address", () => {
	const settings = wranglerSettings({ name: "a", domain: "docs.example.com" }, "dist", "/", []);
	expect(settings).toMatchObject({ workers_dev: false, routes: [{ pattern: "docs.example.com", custom_domain: true }] });
	expect(settings).not.toHaveProperty("main");
});

test("redirects of the writer stay first, except those that take everything", () => {
	const files = ["index.html", "a/index.html", "b/index.html", "404.html"];
	expect(withPages("/a /x/ 302\n/old/* /new/:splat 301\n", files, "/")).toBe("/a /x/ 302\n/b /b/ 301\n/old/* /new/:splat 301\n");
	const many = Array.from({ length: 3000 }, (_, i) => `p${i}/index.html`);
	expect(withPages("/a /x/\n", many, "/").trim().split("\n")).toHaveLength(2000);
});
