import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { testSite } from "../support/site";

const CONFIG = 'export default { title: "Lamps & more", site: "https://docs.example.com", base: "/v1/" };\n';
const CHANGELOG =
	'# News\n\n:::update[2.3.0]{date=2026-11-02}\nOld.\n:::\n\n:::update[2.4.0]{date=2026-12-18}\n:::note\nSee [setup](./index.md) and [below](#2-3-0).\n:::\n:::\n\n:::update[Soon]\nLater.\n:::\n';

describe("feeds", () => {
	test("a changelog with dates, the newest first", async () => {
		const project = testSite({ "pancakemd.config.ts": CONFIG, "content/index.md": "# Home\n", "content/news.md": CHANGELOG });
		await project.build();
		const feed = project.out("news/feed.xml");
		expect([...feed.matchAll(/<item><title>([^<]+)/g)].map((match) => match[1])).toEqual(["2.4.0", "2.3.0"]);
		expect(feed).toContain("<title>News | Lamps &amp; more</title>");
		expect(feed).toContain("<link>https://docs.example.com/v1/news/#2-4-0</link>");
		expect(feed).toContain("<pubDate>Fri, 18 Dec 2026 00:00:00 GMT</pubDate>");
		expect(feed).toContain("href=&quot;https://docs.example.com/v1/&quot;");
		expect(feed).toContain("href=&quot;https://docs.example.com/v1/news/#2-3-0&quot;");
		expect(project.out("news/index.html")).toContain('type="application/rss+xml" title="News" href="/v1/news/feed.xml"');
		expect(project.out("index.html")).not.toContain("rss+xml");
	});

	test("a folder whose pages have a date", async () => {
		const project = testSite({
			"pancakemd.config.ts": CONFIG,
			"content/index.md": "---\ntitle: Home\nfeed: false\n---\n",
			"content/blog/index.md": "# Blog\n",
			"content/blog/one.md": "---\ntitle: One\ndate: 2026-01-05\ndescription: First <post>\n---\n",
			"content/blog/two.md": "---\ntitle: Two\ndate: 2026-02-05\ndraft: true\n---\n",
			"content/blog/three.md": "---\ntitle: Three\n---\n",
		});
		await project.build();
		const feed = project.out("blog/feed.xml");
		expect(feed.match(/<item>/g)).toHaveLength(1);
		expect(feed).toContain("First &amp;lt;post&amp;gt;");
		expect(existsSync(join(project.root, "dist/feed.xml"))).toBe(false);
	});

	test("a page that is not translated names no feed", async () => {
		const project = testSite({
			"pancakemd.config.ts": CONFIG.replace(" };", ', languages: ["en", "nl"] };'),
			"content/index.md": "---\ntitle: Home\nfeed: false\n---\n",
			"content/news.md": CHANGELOG,
			"content/blog/index.md": "# Blog\n",
			"content/blog/one.md": "---\ntitle: One\ndate: 2026-01-05\n---\n",
			"content/nl/index.md": "---\ntitle: Thuis\nfeed: false\n---\n",
			"content/nl/blog/index.md": "# Berichten\n",
		});
		await project.build();
		expect(project.out("news/index.html")).toContain("news/feed.xml");
		for (const name of ["news", "blog"]) {
			expect(project.out(`nl/${name}/index.html`)).not.toContain("feed.xml");
			expect(existsSync(join(project.root, `dist/nl/${name}/feed.xml`))).toBe(false);
		}
	});

	test("needs an address", async () => {
		const project = testSite({ "content/index.md": CHANGELOG });
		await project.build();
		expect(existsSync(join(project.root, "dist/feed.xml"))).toBe(false);
		expect(project.out("index.html")).not.toContain("rss+xml");
	});
});
