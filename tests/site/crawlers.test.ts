import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { changedPages, indexNow } from "../../packages/pancakemd/src/commands/index-now";
import { crawlerRules, refusesCrawlers, robotsTxt } from "../../packages/pancakemd/src/publish/robots";
import { page, testSite } from "../support/site";

const SITE = 'site: "https://docs.example.com"';
const site = (options: string, more: Record<string, string> = {}) =>
	testSite({ "pancakemd.config.ts": `export default { title: "Lamp", ${options} };\n`, "content/index.md": page("Hi."), "content/a.md": page("Text.", "A"), ...more });

/** The names that may not read the site. */
function refused(robots: string): string[] {
	const group = robots.split("\n\n").find((part) => part.includes("Disallow: /")) ?? "";
	return [...group.matchAll(/^User-agent: (.+)$/gm)].map(([, name = ""]) => name);
}

describe("robots.txt", () => {
	const text = (given: Parameters<typeof crawlerRules>[0], searchEngines = true) => robotsTxt(crawlerRules(given), searchEngines, "/", "https://a.nl");

	test("by default everyone is welcome", () => {
		expect(refused(text(undefined))).toEqual([]);
		expect(text(undefined)).not.toContain("Content-Signal");
		expect(refusesCrawlers(crawlerRules())).toBe(false);
	});

	test("no-training refuses training only", () => {
		const robots = text("no-training");
		expect(refused(robots)).toContain("__usage_ai-training");
		expect(refused(robots)).toContain("GPTBot");
		expect(refused(robots)).not.toContain("OAI-SearchBot");
		expect(robots).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no");
	});

	test("each purpose and each crawler has its own switch", () => {
		const robots = text({ search: false, bots: { PerplexityBot: true, MyBot: false } });
		expect(refused(robots)).toContain("OAI-SearchBot");
		expect(refused(robots)).toContain("MyBot");
		expect(refused(robots)).not.toContain("PerplexityBot");
		expect(refused(robots)).not.toContain("GPTBot");
		expect(robots).toContain("User-agent: PerplexityBot\nAllow: /");
	});

	test("search engines are kept out apart from AI", () => {
		const robots = text("allow", false);
		expect(refused(robots)).toEqual([]);
		expect(robots).toContain("Content-Signal: search=no, ai-input=yes, ai-train=yes");
		expect(robots).not.toContain("Sitemap:");
	});
});

test("searchEngines: false marks every page and file, and leaves the sitemap out", async () => {
	const project = site(`${SITE}, searchEngines: false`);
	await project.build();
	expect(project.out("a/index.html")).toContain('<meta name="robots" content="noindex">');
	expect(project.out("_headers")).toContain("X-Robots-Tag: noindex");
	expect(existsSync(join(project.root, "dist/sitemap.xml"))).toBe(false);
	expect(existsSync(join(project.root, "dist/llms.txt"))).toBe(true);
});

test("a site that refuses training says so on its pages too", async () => {
	const project = site(`${SITE}, aiCrawlers: "no-training", webmcp: { originTrial: "abc" }`);
	await project.build();
	const html = project.out("a/index.html");
	expect(html).toContain('<meta name="tdm-reservation" content="1">');
	expect(html).toContain('<meta http-equiv="origin-trial" content="abc">');
	expect(html).toContain('content="max-image-preview:large"');
	expect(html).toContain("data-pc-webmcp=");
});

describe("the catalog for agents", () => {
	test("names a skill that exists", async () => {
		const project = site(SITE);
		await project.build();
		const catalog = JSON.parse(project.out("ard.json"));
		expect(catalog.entries[0].identifier).toBe("urn:air:docs.example.com:lamp-docs:skill");
		expect(project.out(new URL(catalog.entries[0].url).pathname.slice(1))).toContain("name: lamp-docs\n");
		expect(project.out(".well-known/ard.json")).toBe(project.out("ard.json"));
		expect(project.out("a/index.html")).toContain('<link rel="ard ai-catalog" type="application/json" href="/ard.json">');
	});

	test("is only at the root of a site in a folder", async () => {
		const project = site(`${SITE}, base: "/docs/"`);
		await project.build();
		expect(existsSync(join(project.root, "dist/ard.json"))).toBe(true);
		expect(existsSync(join(project.root, "dist/.well-known"))).toBe(false);
	});

	test("goes away with its option, with llms, when assistants are refused, and without an address", async () => {
		for (const options of [`${SITE}, agentCatalog: false`, `${SITE}, llms: false`, `${SITE}, aiCrawlers: "refuse"`, "agentCatalog: true"]) {
			const project = site(options);
			await project.build();
			expect(existsSync(join(project.root, "dist/ard.json"))).toBe(false);
			expect(project.out("a/index.html")).not.toContain("ai-catalog");
		}
	});
});

test("webmcp: false and no browserAi leave nothing in the page", async () => {
	const project = site("webmcp: false");
	await project.build();
	expect(project.out("a/index.html")).not.toMatch(/data-pc-webmcp|data-pc-ai|origin-trial/);
	const on = site("browserAi: { summary: true }");
	await on.build();
	expect(on.out("a/index.html")).toContain('data-pc-ai="summary"');
	expect(on.out("a/index.html")).not.toContain('data-pc-ai="ask"');
});

describe("IndexNow", () => {
	test("changed pages are those with a recent date, or without one", () => {
		const map =
			"<url><loc>https://a.nl/x/?a=1&amp;b=2</loc></url><url><loc>https://a.nl/old/</loc><lastmod>2020-01-01T00:00:00Z</lastmod></url><url><loc>https://a.nl/new/</loc><lastmod>2026-12-29T00:00:00Z</lastmod></url>";
		expect(changedPages(map, Date.parse("2026-12-28"))).toEqual(["https://a.nl/x/?a=1&b=2", "https://a.nl/new/"]);
		expect(changedPages(map)).toHaveLength(3);
	});

	test("sends the pages of a published site, and nothing before its key is there", async () => {
		const sent: { urlList: string[]; key: string }[] = [];
		let folder = "";
		const server = Bun.serve({
			port: 0,
			async fetch(request) {
				const { pathname } = new URL(request.url);
				if (request.method === "POST") {
					sent.push((await request.json()) as (typeof sent)[number]);
					return new Response();
				}
				const file = Bun.file(join(folder || "/nowhere", pathname));
				return (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
			},
		});
		const address = `http://localhost:${server.port}`;
		const project = site(`site: "${address}", indexNow: true`);
		await project.build();
		const options = { days: 1, all: true, service: `${address}/send` };
		await expect(indexNow(project.root, options)).rejects.toThrow("is not published yet");
		expect(sent).toEqual([]);
		folder = join(project.root, "dist");
		expect(await indexNow(project.root, options)).toBe(2);
		expect(sent[0]?.urlList.sort()).toEqual([`${address}/`, `${address}/a/`]);
		const key = readdirSync(folder).find((name) => /^[\da-f]{32}\.txt$/.test(name)) ?? "";
		expect(readFileSync(join(folder, key), "utf8")).toBe(sent[0]?.key ?? "");
		server.stop(true);
	});

	test("needs its option", async () => {
		await expect(indexNow(site(SITE).root, { days: 1, all: true })).rejects.toThrow("indexNow: true");
	});
});
