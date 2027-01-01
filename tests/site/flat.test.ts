import { describe, expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const FLAT = {
	"content/index.md": page("Welcome.", "Lantern"),
	"content/usage.md": page("Text.", "Usage"),
	"content/01-install.md": page("Text.", "Install"),
	"content/404.md": page("Gone.", "Not here"),
	"content/api/config.md": page("Text.", "Config"),
	"content/advanced/index.md": page("Text.", "Advanced"),
	"content/advanced/clusters.md": page("Text.", "Clusters"),
};

/** The sidebar as text: "> Name" for a group, and links with their address. */
function sidebar(html: string): string[] {
	const own = /<nav class="pc-sidebar"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
	const found = own.matchAll(/<a [^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>|<summary class="pc-nav-title">(.*?)<\/summary>/g);
	const plain = (text = "") => text.replace(/<svg.*?<\/svg>|<[^>]+>/g, "");
	return [...found].map(([, href, link, group]) => (group === undefined ? `${plain(link)} ${href}` : `> ${plain(group)}`));
}

describe("pages directly in the content folder", () => {
	test("get one sidebar for the whole site: home, pages, folders", async () => {
		const site = testSite(FLAT);
		expect((await site.build()).warnings).toEqual([]);
		const usage = site.out("usage/index.html");
		expect(sidebar(usage)).toEqual([
			"Lantern /",
			"Install /install/",
			"Usage /usage/",
			"Advanced /advanced/",
			"Clusters /advanced/clusters/",
			"> API",
			"Config /api/config/",
		]);
		expect(usage).toContain('href="/usage/" aria-current="page"');
		expect(usage).toMatch(/rel="prev"[^>]*href="\/install\/"|href="\/install\/"[^>]*rel="prev"/);
		expect(usage).not.toContain('class="pc-categories"');
		expect(sidebar(site.out("index.html"))).toHaveLength(7);
		expect(sidebar(site.out("api/config/index.html"))).toHaveLength(7);
		expect(sidebar(site.out("404.html"))).toEqual([]);
	});

	test("a landing page stays out of the sidebar", async () => {
		const site = testSite({ ...FLAT, "content/index.md": "---\ntitle: Lantern\nlayout: home\n---\n\nHi.\n" });
		await site.build();
		expect(sidebar(site.out("usage/index.html"))[0]).toBe("Install /install/");
		expect(sidebar(site.out("index.html"))).toEqual([]);
	});

	test("nothing changes for folders when the page has sidebar: false", async () => {
		const files = {
			"content/index.md": page("Welcome.", "Lantern"),
			"content/404.md": page("Gone.", "Not here"),
			"content/privacy.md": "---\ntitle: Privacy\nsidebar: false\n---\n\nText.\n",
			"content/guide/start.md": page("Text.", "Start"),
			"content/api/config.md": page("Text.", "Config"),
		};
		const site = testSite(files);
		await site.build();
		expect(sidebar(site.out("guide/start/index.html"))).toEqual(["Start /guide/start/"]);
		expect(site.out("guide/start/index.html")).toContain('class="pc-categories"');
		expect(sidebar(site.out("index.html"))).toEqual([]);
		expect(sidebar(site.out("privacy/index.html"))).toEqual([]);
	});

	test("nav is one list, or a list for a folder", async () => {
		const listed = testSite({
			...FLAT,
			"pancakemd.config.ts": 'export default { nav: ["usage", { label: "More", items: ["api/config"] }, "...", "advanced"] };',
		});
		expect((await listed.build()).warnings).toEqual([]);
		expect(sidebar(listed.out("usage/index.html"))).toEqual([
			"Usage /usage/",
			"> More",
			"Config /api/config/",
			"Lantern /",
			"Install /install/",
			"Advanced /advanced/",
			"Clusters /advanced/clusters/",
		]);
		const inside = testSite({ ...FLAT, "pancakemd.config.ts": 'export default { nav: { api: ["/usage", "..."] } };' });
		expect((await inside.build()).warnings).toEqual([]);
		expect(sidebar(inside.out("usage/index.html")).slice(-3)).toEqual(["> API", "Usage /usage/", "Config /api/config/"]);
	});

	test("a list on a site with only folders makes one sidebar of them", async () => {
		const own = testSite({
			"content/guide/start.md": page("Text.", "Start"),
			"content/guide/more.md": page("Text.", "More"),
			"content/api/lamps.md": page("Text.", "Lamps"),
			"pancakemd.config.ts": 'export default { nav: [{ label: "First", items: ["guide/start", "api/lamps"] }, "..."] };',
		});
		const { warnings } = await own.build();
		expect(warnings).toEqual([]);
		const expected = ["> First", "Start /guide/start/", "Lamps /api/lamps/", "> Guide", "More /guide/more/"];
		expect(sidebar(own.out("guide/start/index.html"))).toEqual(expected);
		expect(sidebar(own.out("api/lamps/index.html"))).toEqual(expected);
	});
});
