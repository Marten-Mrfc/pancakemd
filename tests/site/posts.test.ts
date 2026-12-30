import { expect, test } from "bun:test";
import { join } from "node:path";
import { check } from "../../packages/pancakemd/src/commands/check";
import { createEngine } from "../../packages/pancakemd/src/native";
import { eventually, page, testSite } from "../support/site";

const post = (title: string, date: string, more = "") => `---\ntitle: ${title}\ndate: ${date}\n${more}---\n\nText of ${title}.\n`;
const files = {
	"content/index.md": page('::posts{from="/blog" limit=1}', "Home"),
	"content/blog/index.md": page("::posts\n\n::posts{tag=Release}", "Blog"),
	"content/blog/a.md": post("Oldest", "2024-01-02", "tags: release, news\n"),
	"content/blog/b.md": post("Newest", "2026-03-04", "authors: [ada, Bo]\nimage: ../pics/b.png\ntags: [news]\n"),
	"content/blog/c.md": post("Middle", "2025-05-06"),
	"content/blog/about.md": page("No date.", "About"),
	"content/other/d.md": post("Elsewhere", "2026-09-09"),
	"content/pics/b.png": "x",
	"content/pics/ada.png": "y",
	"content/data/authors.yml": "ada:\n  name: Ada L\n  url: https://ada.dev\n  image: /docs/pics/ada.png\n",
	"pancakemd.config.ts": 'export default { base: "/docs/" };',
};

const titles = (html: string) => [...html.matchAll(/<(?:p|h2) class="pc-post-title"><a href="[^"]*">([^<]*)/g)].map((match) => match[1]);

test("lists the pages with a date, the newest first, and writes who wrote them", async () => {
	const site = testSite(files);
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	expect(report.unused).toEqual([]);
	const blog = site.out("blog/index.html");
	expect(titles(blog)).toEqual(["Newest", "Middle", "Oldest", "Oldest"]);
	expect(blog.match(/class="pc-posts-filter"/g)).toHaveLength(1);
	expect(blog).toContain('data-tag="news"');
	expect(blog).toContain('src="/docs/pics/b.png"');
	expect(titles(site.out("index.html"))).toEqual(["Newest"]);
	const newest = site.out("blog/b/index.html");
	expect(newest).toContain('<time datetime="2026-03-04"');
	expect(newest).toContain('<a href="/docs/blog/authors/ada/">Ada L</a>');
	expect(newest).toContain('<a href="/docs/blog/authors/bo/">Bo</a>');
	expect(newest.indexOf("/docs/blog/c/")).toBeLessThan(newest.indexOf("/docs/blog/a/"));
	expect(newest.indexOf("/docs/blog/a/")).toBeLessThan(newest.indexOf("/docs/blog/about/"));
	expect(site.out("pics/ada.png")).toBe("y");
	expect(site.out("blog/index.md")).toContain("- [Newest](/docs/blog/b.md) (2026-03-04): Text of Newest.");
});

test("a list without posts is a warning", async () => {
	const site = testSite({ "content/index.md": page("::posts{from=/nope}") });
	expect((await check(site.root, { quiet: true })).map(({ message }) => message)).toEqual(["::posts found no page with a date in /nope/"]);
});

test("a new post shows up in dev", async () => {
	const site = testSite(files);
	const { url } = await site.dev();
	await eventually(`${url}blog/`, "Newest");
	site.write("content/blog/z.md", post("Fresh", "2026-12-12"));
	expect(titles(await eventually(`${url}blog/`, "Text of Fresh"))[0]).toBe("Fresh");
});

test("a change in the text of a post reaches the lists in dev", async () => {
	const site = testSite(files);
	const { url } = await site.dev();
	await eventually(`${url}blog/`, "Text of Middle");
	site.write("content/blog/c.md", post("Middle", "2025-05-06").replace("Text of", "Other words of"));
	expect(titles(await eventually(`${url}blog/`, "Other words of Middle"))).toEqual(["Newest", "Middle", "Oldest", "Oldest"]);
	expect(titles(await eventually(`${url}blog/tags/news/`, "Newest"))).toEqual(["Newest", "Oldest"]);
});

test("the pages of a long blog do not each carry all posts", () => {
	const posts = Array.from({ length: 60 }, (_, i) => [`content/blog/p${i}.md`, post(`Post ${i}`, "2026-01-02", "tags: news\n")]);
	const site = testSite({ "content/blog/index.md": page("::posts", "Blog"), ...Object.fromEntries(posts) });
	const engine = createEngine({ contentDir: join(site.root, "content"), base: "/", git: false });
	engine.load();
	expect(JSON.parse(engine.posts())).toHaveLength(60);
	for (const route of ["/blog/", "/blog/page/2/", "/blog/tags/news/"]) {
		expect(engine.page(route)?.length).toBeLessThan(2000);
	}
});

test("every tag and author of a blog has a page, unless you write it yourself", async () => {
	const site = testSite({
		...files,
		"content/blog/tags/release.md": page("My own words.", "Releases"),
		"pancakemd.config.ts": 'export default { base: "/docs/", site: "https://example.com", editLink: "https://example.com/edit/{path}" };',
	});
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const news = site.out("blog/tags/news/index.html");
	expect(titles(news)).toEqual(["Newest", "Oldest"]);
	expect(news).toContain('<a class="pc-posts-all" href="/docs/blog/">');
	expect(news).not.toContain("example.com/edit");
	const ada = site.out("blog/authors/ada/index.html");
	expect(titles(ada)).toEqual(["Newest"]);
	expect(ada).toMatch(/<h1[^>]*>Ada L</);
	expect(ada).toContain('<a href="https://ada.dev">ada.dev</a>');
	expect(site.out("blog/tags/release/index.html")).toContain("My own words.");
	expect(site.out("blog/a/index.html")).toContain('<a class="pc-byline-tag" href="/docs/blog/tags/release/">release</a>');
	expect(site.out("sitemap.xml")).toContain("https://example.com/docs/blog/tags/news/");
	expect(news.slice(news.indexOf('id="pc-sidebar"'), news.indexOf("<main"))).not.toContain("/tags/news/");
	expect(news).not.toContain("text/markdown");
	expect(site.out("llms.txt")).not.toContain("tags/news");
	expect(() => site.out("other/tags/news/index.html")).toThrow();
	expect(await check(site.root, { quiet: true })).toEqual([]);
});

test("a new tag gets its page in dev, and loses it again", async () => {
	const site = testSite(files);
	const { url } = await site.dev();
	await eventually(`${url}blog/tags/news/`, "Newest");
	site.write("content/blog/z.md", post("Fresh", "2026-12-12", "tags: brand new\n"));
	await eventually(`${url}blog/tags/brand-new/`, "Fresh");
	site.write("content/blog/z.md", post("Fresh", "2026-12-12"));
	await eventually(`${url}blog/tags/brand-new/`, "404");
});

test("a long blog is split into pages, with an archive and overviews of tags and authors", async () => {
	const site = testSite({
		...files,
		"content/blog/index.md": "---\ntitle: Blog\npostsPerPage: 2\n---\n\n::posts\n",
		"content/blog/2023-07-08-dated.md": "Above.\n\n<!-- truncate -->\n\nBelow.\n",
		"content/blog/hidden.md": post("Hidden", "2026-10-10", "unlisted: true\n"),
		"content/data/tags.yml": "news:\n  label: In the news\n  description: What happened.\n",
		"pancakemd.config.ts": 'export default { base: "/docs/", site: "https://example.com" };',
	});
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const first = site.out("blog/index.html");
	expect(titles(first)).toEqual(["Newest", "Middle"]);
	expect(first).toContain('<a href="/docs/blog/page/2/" rel="next">');
	expect(first).toContain('<a href="/docs/blog/tags/news/">In the news</a>');
	expect(first).toContain('href="/docs/blog/atom.xml"');
	const second = site.out("blog/page/2/index.html");
	expect(titles(second)).toEqual(["Oldest", "Dated"]);
	expect(site.out("blog/page/2/index.html")).toContain("Above.");
	expect(site.out("blog/page/2/index.html")).not.toContain("Below.");
	expect(site.out("blog/2023-07-08-dated/index.html")).toContain('<time datetime="2023-07-08"');
	expect(site.out("blog/hidden/index.html")).toContain('content="noindex"');
	expect(site.out("blog/feed.xml")).not.toContain("Hidden");
	expect(site.out("blog/atom.xml")).toContain("<title>Newest</title>");
	expect(JSON.parse(site.out("blog/feed.json")).items).toHaveLength(4);
	expect(site.out("blog/archive/index.html")).toContain('<h2 id="2023">2023</h2>');
	expect(site.out("blog/tags/index.html")).toContain("What happened.");
	expect(site.out("blog/tags/news/index.html")).toMatch(/<h1[^>]*>In the news</);
	expect(site.out("blog/authors/index.html")).toContain('<a href="/docs/blog/authors/ada/">Ada L</a>');
	const newest = site.out("blog/b/index.html");
	expect(newest).toContain("1 min read");
	expect(newest).toContain("Older post");
});
