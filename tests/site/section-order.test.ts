import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const API = `openapi: 3.0.0
info: { title: Kiln API, version: "1" }
paths:
  /pots:
    get: { summary: List pots, responses: { "200": { description: Pots } } }
`;
const post = (title: string, date: string) => `---\ntitle: ${title}\ndate: ${date}\n---\n\nText.\n`;
const files = {
	"content/index.md": page("Hello.", "Home"),
	"content/api.yaml": API,
	"content/blog/index.md": page("::posts", "Blog"),
	"content/blog/old.md": post("Old", "2025-01-01"),
	"content/blog/new.md": post("New", "2026-01-01"),
	"content/guide/index.md": page("Start.", "Guide"),
	"content/guide/z-last.md": page("End.", "Last"),
};

const sections = (html: string) => Array.from(/class="pc-categories"[\s\S]*?<\/nav>/.exec(html)?.[0].matchAll(/<a[^>]*>([^<]*)/g) ?? [], (match) => match[1]);
const beside = (html: string) => Array.from(/<nav class="pc-pager"[\s\S]*?<\/nav>/.exec(html)?.[0].matchAll(/href="([^"]*)"/g) ?? [], (match) => match[1] ?? "");

test("written sections come first, then the API, then the blog, which Next skips", async () => {
	const site = testSite(files);
	await site.build();
	expect(sections(site.out("index.html"))).toEqual(["Guide", "Kiln API", "Blog"]);
	expect(beside(site.out("index.html"))).toEqual(["/guide/"]);
	expect(beside(site.out("guide/z-last/index.html"))).toEqual(["/guide/", "/api/"]);
	expect(beside(site.out("blog/index.html"))).toEqual([]);
	expect(beside(site.out("blog/new/index.html"))).toEqual(["/blog/", "/blog/old/"]);
	expect(beside(site.out("blog/old/index.html"))).toEqual(["/blog/new/"]);
});

test("a number or order still decides, and a site with one sidebar has the blog last", async () => {
	const site = testSite({ ...files, "content/blog/index.md": "---\ntitle: Blog\norder: 1\n---\n\n::posts\n" });
	await site.build();
	expect(sections(site.out("index.html"))).toEqual(["Blog", "Guide", "Kiln API"]);
	const flat = testSite({ ...files, "content/install.md": page("Install.", "Install") });
	await flat.build();
	const groups = Array.from(flat.out("install/index.html").matchAll(/<summary[^>]*>(?:<span[^>]*>)?([^<]*)/g), (match) => match[1]);
	expect(groups.filter((name) => /Guide|Kiln|Blog/.test(name ?? ""))).toEqual(["Pages in Guide", "Pages in Kiln API", "Pages in Blog"]);
	expect(beside(flat.out("blog/old/index.html"))).toEqual(["/blog/new/"]);
	expect(beside(flat.out("guide/z-last/index.html"))[1]).toBe("/api/");
});
