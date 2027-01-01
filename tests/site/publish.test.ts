import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { vercelConfig } from "../../packages/pancakemd/src/publish/hosts";
import { page, testSite } from "../support/site";

const SITE = 'site: "https://docs.example.com"';
const config = (options: string) => `export default { title: "Docs", ${options} };\n`;

const HOST_VARIABLES = ["NETLIFY", "URL", "VERCEL", "VERCEL_PROJECT_PRODUCTION_URL"];
afterEach(() => {
	for (const name of HOST_VARIABLES) {
		delete process.env[name];
	}
});

test("a browser can search the site from its address bar", async () => {
	const project = testSite({ "pancakemd.config.ts": `export default { title: "Lamps & more lights", ${SITE}, base: "/v1/" };`, "content/index.md": page("Hi."), "content/more.md": page("More.") });
	await project.build();
	expect(project.out("opensearch.xml")).toContain("<ShortName>Lamps &amp; more lig</ShortName>");
	expect(project.out("opensearch.xml")).toContain('template="https://docs.example.com/v1/?search={searchTerms}"');
	expect(project.out("index.html")).toContain('type="application/opensearchdescription+xml"');
	expect(project.out("more/index.html")).not.toContain("opensearch");
});

describe("head", () => {
	test("a page has a description, a canonical address and a social card", async () => {
		const project = testSite({
			"pancakemd.config.ts": config(`${SITE}, base: "/v1/", languages: ["nl"], description: "Alles over lampen."`),
			"content/index.md": page("Welkom."),
			"content/guide/index.md": page("Hoi.", "Gids"),
			"content/guide/start.md": page('First **"paragraph"** here.\n\n![](x.png)', "Start"),
			"content/public/social.png": "x",
		});
		await project.build();
		const html = project.out("guide/start/index.html");
		expect(html).toContain('<html lang="nl"');
		expect(html).toContain("<title>Start | Docs</title>");
		expect(html).toContain('<meta name="description" content="First &quot;paragraph&quot; here.">');
		expect(html).toContain('<link rel="canonical" href="https://docs.example.com/v1/guide/start/">');
		expect(html).toContain('<meta property="og:image" content="https://docs.example.com/v1/social.png">');
		expect(html).toContain('<link rel="describedby" type="text/plain" href="/v1/llms.txt">');
		expect(project.out("index.html")).toContain('<meta name="description" content="Alles over lampen.">');
		const facts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1] ?? ""));
		expect(facts.map((fact) => fact["@type"])).toEqual(["TechArticle", "BreadcrumbList"]);
		expect(facts[1].itemListElement.map((item: { name: string }) => item.name)).toEqual(["Docs", "Gids", "Start"]);
		expect(existsSync(join(project.root, "dist/public"))).toBe(false);
	});

	test("frontmatter wins", async () => {
		const project = testSite({
			"pancakemd.config.ts": config(`${SITE}, head: [{ script: { src: "/stats.js", defer: true } }]`),
			"content/index.md": page("Hi."),
			"content/a/b.md":
				"---\ntitle: B\nseoTitle: All about B\nseoDescription: Everything on `B`.\nimage: ./card.png\nhead:\n  - meta: { name: x, content: y }\ncanonical: ../index.md\n---\n\nText </script> here.\n",
			"content/a/hidden.md": "---\ntitle: Hidden\nnoindex: true\n---\n\nText.\n",
			"content/a/card.png": "x",
		});
		const report = await project.build();
		expect(report.warnings).toEqual([]);
		expect(report.unused).toEqual([]);
		const html = project.out("a/b/index.html");
		expect(html).toContain("<title>All about B</title>");
		expect(html).toContain('<meta name="description" content="Everything on B.">');
		expect(html).toContain('<meta property="og:image" content="https://docs.example.com/a/card.png">');
		expect(html).toContain('<link rel="canonical" href="https://docs.example.com/">');
		expect(html).toContain('<meta name="x" content="y">');
		expect(html).toContain('<script src="/stats.js" defer></script>');
		const hidden = project.out("a/hidden/index.html");
		expect(hidden).toContain('<meta name="robots" content="noindex">');
		expect(hidden).not.toContain("canonical");
		expect(project.out("sitemap.xml")).not.toContain("hidden");
	});

	test("a page without text still has a description", async () => {
		const project = testSite({ "pancakemd.config.ts": config('description: "All about lamps."'), "content/index.md": page("Hi."), "content/list.md": page("- One", "List") });
		await project.build();
		expect(project.out("list/index.html")).toContain('<meta name="description" content="List. All about lamps.">');
	});

	test("without an address nothing is made up", async () => {
		const project = testSite({ "content/index.md": page("Hi.") });
		await project.build();
		expect(project.out("index.html")).not.toMatch(/canonical|og:url|ld\+json/);
	});

	test("a site without a logo gets its first letter as icon", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "components/brand.css": ":root { --pc-accent: light-dark(#fc0, #fd4); --pc-bg: #fff }" });
		await project.build();
		const icon = /<link rel="icon" href="\/([^"]+)" type="image\/svg\+xml">/.exec(project.out("index.html"))?.[1] ?? "";
		expect(project.out(icon)).toContain('fill="#ffcc00"');
		expect(project.out(icon)).toContain('fill="#000"');
		expect(project.out("index.html")).toContain('<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)">');
	});

	test("one icon file becomes every icon", async () => {
		const project = testSite({
			"content/index.md": page("Hi."),
			"content/icon.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="red"/></svg>',
		});
		const report = await project.build();
		expect(report.unused).toEqual([]);
		const html = project.out("index.html");
		expect(html).toMatch(/<link rel="icon" href="\/_pancakemd\/assets\/icon\.\w+\.svg"/);
		expect(html).toMatch(/<link rel="apple-touch-icon" href="\/_pancakemd\/assets\/touch-icon\.\w+\.png"/);
		const ico = readFileSync(join(project.root, "dist/favicon.ico"));
		expect([...ico.subarray(0, 6)]).toEqual([0, 0, 1, 0, 1, 0]);
		expect(ico.subarray(23, 26).toString()).toBe("PNG");
	});
});

describe("hosting", () => {
	test("styles and scripts have a hash and may be cached forever", async () => {
		const project = testSite({ "content/index.md": page("Hi.") });
		await project.build();
		const first = readdirSync(join(project.root, "dist/_pancakemd/assets"));
		project.write("components/x.css", "p { color: teal }");
		await project.build();
		const second = readdirSync(join(project.root, "dist/_pancakemd/assets"));
		const style = (files: string[]) => files.find((file) => file.startsWith("style."));
		expect(style(first)).not.toBe(style(second));
		expect(first.find((file) => file.startsWith("js-"))).toBe(second.find((file) => file.startsWith("js-")));
		expect(project.out("_headers")).toContain("/_pancakemd/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n");
	});

	test("redirects from pages and the config", async () => {
		const project = testSite({
			"pancakemd.config.ts": config(`${SITE}, base: "/v1/", redirects: { "/x.html": "/new/#part", "/away": "https://a.dev/", "/bad": "/nope/" }`),
			"content/index.md": page("Hi."),
			"content/new.md": "---\ntitle: New\nredirectFrom: [/old/, /older, /new/]\n---\n\nText.\n",
			"content/public/_redirects": "/mine /yours 302\n",
		});
		const report = await project.build();
		expect(report.warnings).toEqual([
			"new.md: does not redirect /new/, because there is a page with that address",
			`${join(project.root, "pancakemd.config.ts")}: redirects /bad to /nope/, but there is no such page`,
		]);
		const rules = project.out("_redirects");
		for (const rule of ["/v1/old/ /v1/new/ 301", "/v1/older /v1/new/ 301", "/v1/x/ /v1/new/#part 301", "/v1/away https://a.dev/ 301", "/mine /yours 302"]) {
			expect(rules).toContain(`${rule}\n`);
		}
		expect(project.out("old/index.html")).toContain('content="0;url=/v1/new/"');
		expect(project.out("old/index.html")).toContain('<link rel="canonical" href="https://docs.example.com/v1/new/">');
	});

	test("robots.txt names the sitemap and follows aiCrawlers", async () => {
		const project = testSite({ "pancakemd.config.ts": config(SITE), "content/index.md": page("Hi.") });
		await project.build();
		expect(project.out("robots.txt")).toContain("Sitemap: https://docs.example.com/sitemap.xml");
		expect(project.out("robots.txt")).not.toContain("Disallow");
		const strict = testSite({ "pancakemd.config.ts": config('aiCrawlers: "no-training"'), "content/index.md": page("Hi.") });
		await strict.build();
		expect(strict.out("robots.txt")).toContain("User-agent: GPTBot\n");
		expect(strict.out("robots.txt")).not.toContain("ChatGPT-User");
	});

	test("Vercel gets its own output format, with the address from the environment", async () => {
		process.env.VERCEL = "1";
		process.env.VERCEL_PROJECT_PRODUCTION_URL = "lamps.example.com";
		const project = testSite({ "pancakemd.config.ts": config('base: "/v1/"'), "content/index.md": page("Hi.") });
		await project.build();
		const output = join(project.root, ".vercel/output");
		expect(existsSync(join(output, "static/v1/index.html"))).toBe(true);
		const routes = JSON.parse(readFileSync(join(output, "config.json"), "utf8")).routes as { src?: string; status?: number }[];
		const slash = routes.find((route) => route.status === 308);
		expect("/v1/guide/start").toMatch(new RegExp(slash?.src ?? ""));
		for (const path of ["/v1/guide/", "/v1/a.png", "/.well-known/thing"]) {
			expect(path).not.toMatch(new RegExp(slash?.src ?? ""));
		}
		expect(project.out("index.html")).toContain('href="https://lamps.example.com/v1/"');
	});
});

describe("files", () => {
	test("only files that something uses are published", async () => {
		const project = testSite({
			"content/index.md": page('![A](./a.png)\n\n<video src="./clip.mp4"></video>\n\n[Rules](/rules%20v2.pdf) ![Logo](/logo.png)'),
			"content/a.png": "x",
			"content/clip.mp4": "x",
			"content/rules v2.pdf": "x",
			"content/in-component.svg": "x",
			"content/notes.txt": "secret",
			"content/design/source.psd": "x",
			"content/public/logo.png": "x",
			"content/public/.well-known/thing": "x",
			"content/public/readme.md": "# Not a page",
			"components/Footer.tsx": 'export default () => <img src="/in-component.svg" />;\n',
		});
		const report = await project.build();
		expect(report.unused).toEqual(["design/source.psd", "notes.txt"]);
		expect(report.warnings).toEqual([]);
		expect(report.pages).toBe(1);
		for (const file of ["a.png", "clip.mp4", "rules v2.pdf", "in-component.svg", "logo.png", "readme.md"]) {
			expect(existsSync(join(project.root, "dist", file))).toBe(true);
		}
		expect(existsSync(join(project.root, "dist/notes.txt"))).toBe(false);
	});

	test("dev serves public files, redirects and robots.txt", async () => {
		const project = testSite({
			"content/index.md": "---\ntitle: Home\nredirectFrom: /old/\n---\n\nHi.\n",
			"content/public/hello.txt": "from public",
		});
		const { url } = await project.dev();
		const get = async (path: string) => (await fetch(url + path)).text();
		expect(await get("hello.txt")).toBe("from public");
		expect(await get("old")).toContain(">Home</h1>");
		expect(await get("robots.txt")).toContain("User-agent: *");
		const icon = /<link rel="icon" href="\/([^"]+)"/.exec(await get(""))?.[1] ?? "";
		expect(await get(icon)).toContain("<svg");
	});
});

test("pages ask whether they helped only when an address is set", async () => {
	const files = { "content/index.md": page("Hi."), "content/plain.md": "---\ntitle: Plain\nfeedback: false\n---\n\nText.\n" };
	const quiet = testSite(files);
	await quiet.build();
	expect(quiet.out("index.html")).not.toContain("pc-feedback");

	const project = testSite({ ...files, "pancakemd.config.ts": config('feedback: "/api/feedback", base: "/v1/"') });
	const report = await project.build();
	expect(report.warnings).toEqual([]);
	expect(project.out("index.html")).toContain('action="/api/feedback"');
	expect(project.out("index.html")).toContain('name="page" value="/v1/"');
	expect(project.out("plain/index.html")).not.toContain("pc-feedback");

	project.write("pancakemd.config.ts", config('feedback: "javascript:alert(1)"'));
	await expect(project.build()).rejects.toThrow("feedback needs an address");
});

test("Vercel finds an old address with an accent, encoded or not", () => {
	const { routes } = vercelConfig({ base: "/", redirects: [{ from: "/début/", to: "/start/" }], markdown: false }) as { routes: { src?: string }[] };
	const pattern = new RegExp(routes[0]?.src ?? "");
	expect(["/début", "/début/", "/d%C3%A9but/"].map((path) => pattern.test(path))).toEqual([true, true, true]);
	expect(pattern.test("/debut/")).toBe(false);
});

describe("all pages in one", () => {
	const files = {
		"content/index.md": page("[Start](guide/start.md#same) and [here](#own)\n\n## Own"),
		"content/guide/start.md": page("## Same\n\nBack [home](../index.md).", "Start"),
		"content/guide/end.md": page("## Same\n\n![](x.png)", "End"),
		"content/guide/x.png": "x",
	};

	test("ids stay unique and links between pages stay inside", async () => {
		const project = testSite({ ...files, "pancakemd.config.ts": config('base: "/v1/", languages: ["en", "nl"], printPage: true') });
		await project.build();
		const html = project.out("print/index.html");
		const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(html).toContain('href="#p-guide-start-same"');
		expect(html).toContain('id="p-guide-end-same"');
		expect(html).toContain('href="#p-home-own"');
		expect(html).toContain('<meta name="robots" content="noindex">');
		expect(html).toMatch(/<title>Print all pages \| /);
		expect(html.match(/<main/g)).toHaveLength(1);
		expect(project.out("guide/start/index.html")).toContain('href="/v1/print/"');
		expect(existsSync(join(project.root, "dist/nl/print/index.html"))).toBe(true);
		expect(project.out("llms.txt")).not.toContain("print");
	});

	test("it is off by default, and a page of your own with that address is an error", async () => {
		const plain = testSite(files);
		await plain.build();
		expect(existsSync(join(plain.root, "dist/print"))).toBe(false);
		const taken = testSite({ ...files, "content/print.md": page("Mine."), "pancakemd.config.ts": config("printPage: true") });
		await expect(taken.build()).rejects.toThrow("there already is a page with that address");
	});
});

test("offline lists what pages need, with a hash that only changes with the file", async () => {
	const project = testSite({
		"pancakemd.config.ts": config('base: "/v1/", offline: true, printPage: true'),
		"content/index.md": page("Hi."),
		"content/a b.md": page("Hi.", "Space"),
	});
	const listed = async () => {
		await project.build();
		return JSON.parse(project.out("sw.js").match(/(\{"\/v1.*\})\);/)?.[1] ?? "") as Record<string, string>;
	};
	const before = await listed();
	expect(Object.keys(before)).toContain("/v1/");
	expect(Object.keys(before)).toContain("/v1/404.html");
	expect(Object.keys(before).some((path) => path.endsWith(".css"))).toBe(true);
	expect(Object.keys(before).filter((path) => /print|\.md$|sw\.js|llms.*\.txt$/.test(path))).toEqual([]);
	expect(Object.keys(before)).toContain("/v1/search/words.txt");
	expect(await listed()).toEqual(before);
	expect(project.out("index.html")).toContain('register("/v1/sw.js")');
});
