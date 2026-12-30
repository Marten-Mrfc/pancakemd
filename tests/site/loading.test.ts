import { expect, test } from "bun:test";
import { cp } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { preview } from "../../packages/pancakemd/src/preview";
import { page, testSite } from "../support/site";

const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20"><path d="M0 0h1" fill="#f00"/></svg>';

test("preview compresses text, keeps hashed files in the browser and confirms unchanged pages", async () => {
	const site = testSite({ "content/index.md": page("Some text. ".repeat(100)) });
	await site.build();
	const server = await preview(site.root, { quiet: true, port: 0 });
	const get = (path: string, headers: Record<string, string> = {}) => fetch(new URL(path, server.url), { headers: { "accept-encoding": "identity", ...headers }, decompress: false });
	const plain = await get("/");
	expect(plain.headers.get("content-encoding")).toBeNull();
	expect(plain.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
	const text = await plain.text();
	const small = await get("/", { "accept-encoding": "gzip" });
	expect(small.headers.get("content-encoding")).toBe("gzip");
	expect(small.headers.get("vary")).toBe("Accept-Encoding");
	expect(gunzipSync(await small.bytes()).toString()).toBe(text);
	expect((await get("/", { "accept-encoding": "gzip, br;q=0, zstd" })).headers.get("content-encoding")).toBe("zstd");
	expect((await get("/", { "accept-encoding": "gzip, br" })).headers.get("content-encoding")).toBe("br");
	const again = await get("/", { "if-none-match": plain.headers.get("etag") ?? "" });
	expect(again.status).toBe(304);
	const script = /src="([^"]+client\.js)"/.exec(text)?.[1] ?? "";
	expect((await get(script)).headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
	expect((await get("/search/words.txt")).headers.get("cache-control")).toContain("immutable");
	expect((await get("/search/index.json")).headers.get("cache-control")).toContain("max-age=0");
	const missing = await get("/no/", { "accept-encoding": "gzip" });
	expect(missing.status).toBe(404);
	expect(missing.headers.get("content-type")).toContain("text/html");
	await server.stop();
});

test("a small logo is in the page, and a large one is a file", async () => {
	const config = 'export default { logo: { light: "logo.svg", dark: "large.svg" } };';
	const site = testSite({ "content/index.md": page("Hi."), "content/logo.svg": LOGO, "content/large.svg": LOGO.replace("M0 0h1", "M0 0h1".repeat(400)), "pancakemd.config.ts": config });
	await site.build();
	const html = site.out("index.html");
	const address = /class="pc-only-light"[^>]* src="([^"]+)"/.exec(html)?.[1] ?? "";
	expect(await (await fetch(address)).text()).toBe(LOGO.replaceAll('"', "'"));
	expect(html).toMatch(/class="pc-only-dark"[^>]* src="\/large\.svg"/);
});

test("only a picture at the top of a page loads right away", async () => {
	const picture = "![A lamp](https://example.com/a.png)";
	const site = testSite({ "content/index.md": page(`${picture}\n\n${picture}`), "content/later.md": page(`${"Some text. ".repeat(40)}\n\n## Part\n\n${picture}`) });
	await site.build();
	const images = (file: string) => (site.out(file).match(/<img src="https[^>]+>/g) ?? []).map((tag) => (tag.includes('fetchpriority="high"') ? "now" : tag.includes('loading="lazy"') ? "later" : "?"));
	expect(images("index.html")).toEqual(["now", "later"]);
	expect(images("later/index.html")).toEqual(["later"]);
});

test("the browser finds the picture for its theme before any script", async () => {
	const pair = "![A lamp](https://example.com/a.png){dark=https://example.com/b.png}";
	const site = testSite({ "content/index.md": page(`Text.\n\n${pair}\n\n${pair}`) });
	await site.build();
	const html = site.out("index.html");
	const preloads = [...html.matchAll(/<link rel="preload" as="image" href="([^"]+)" media="\(prefers-color-scheme:(\w+)\)" fetchpriority="high">/g)];
	expect(preloads.map(([, href, theme]) => [href, theme])).toEqual([["https://example.com/a.png", "light"], ["https://example.com/b.png", "dark"]]);
	expect(html.match(/loading="lazy"/g)).toHaveLength(4);
});

test("both pictures of a comparison at the top load right away", async () => {
	const site = testSite({ "content/index.md": page(":::compare\n![A](https://example.com/a.png)\n![B](https://example.com/b.png)\n:::") });
	await site.build();
	expect(site.out("index.html").match(/<img [^>]*https[^>]*>/g)?.map((tag) => tag.includes('fetchpriority="high"') && !tag.includes("lazy"))).toEqual([true, true]);
});

test("cards and posts get their pictures in the size they show", async () => {
	const file = join(import.meta.dir, "../../examples/kitchen-sink/content/images/panel.png");
	const site = testSite({
		"content/index.md": page('::posts\n\n<Card title="A" image="./panel.png" />'),
		"content/blog/a.md": '---\ntitle: A\ndate: 2026-12-01\nimage: ../panel.png\nauthor: ada\n---\n\nText.\n',
		"content/data/authors.yml": "ada: { name: Ada, image: /panel.png }",
		"pancakemd.config.ts": 'export default { base: "/docs/" };',
	});
	await cp(file, join(site.root, "content/panel.png"));
	await site.build();
	const html = site.out("index.html");
	for (const name of ["pc-card-image", "pc-post-image"]) {
		const tag = new RegExp(`<img class="${name}"[^>]*>`).exec(html)?.[0] ?? "";
		expect(tag).toContain('width="1200" height="675"');
		for (const [, address = ""] of tag.matchAll(/\/docs\/(\S+\.webp) \d+w/g)) {
			expect(site.out(address).length).toBeGreaterThan(0);
		}
		expect(tag).toContain(name === "pc-post-image" ? " 240w" : " 480w");
	}
	expect(site.out("blog/a/index.html")).toContain('src="/docs/panel.png"');
});
