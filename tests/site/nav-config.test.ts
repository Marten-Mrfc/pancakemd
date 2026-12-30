import { describe, expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { type TestSite, eventually, page, testSite } from "../support/site";

function site(nav: string, more = ""): TestSite {
	return testSite({
		"content/index.md": page("Home."),
		"content/guide/index.md": page("All about it.", "Guide"),
		"content/guide/01-start.md": page("Text.", "Start"),
		"content/guide/02-style.md": page("Text.", "Style"),
		"content/guide/03-deep/01-one.md": page("Text.", "One"),
		"content/guide/03-deep/02-two.md": page("Text.", "Two"),
		"content/guide/hidden.md": "---\ntitle: Hidden\nsidebar: false\n---\n\nText.\n",
		"content/reference/config.md": page("Text.", "Config"),
		"pancakemd.config.ts": `export default { nav: ${nav}, ${more} };`,
	});
}

/** The sidebar as text: "> Name" for a group, and links with their address. */
function sidebar(html: string): string[] {
	const own = /<nav class="pc-sidebar"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
	const found = own.matchAll(/<a [^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>|<summary class="pc-nav-title">(.*?)<\/summary>/g);
	const plain = (text = "") => text.replace(/<svg.*?<\/svg>|<[^>]+>/g, "");
	return [...found].map(([, href, link, group]) => (group === undefined ? `${plain(link)} ${href}` : `> ${plain(group)}`));
}

describe("nav in the config", () => {
	test("orders pages, makes groups and links elsewhere, and keeps the pages it does not name", async () => {
		const own = site(
			'{ guide: ["02-style.md", { label: "More", items: ["deep/two", "hidden", { label: "Repo", href: "https://x.dev" }] }, "...", { label: "Options", href: "/reference/config.md" }] }',
		);
		expect((await own.build()).warnings).toEqual([]);
		const html = own.out("guide/style/index.html");
		expect(sidebar(html)).toEqual([
			"Style /guide/style/",
			"> More",
			"Two /guide/deep/two/",
			"Hidden /guide/hidden/",
			"Repo https://x.dev",
			"Start /guide/start/",
			"> Deep",
			"One /guide/deep/one/",
			"Options /reference/config/",
		]);
		const last = own.out("guide/deep/one/index.html");
		expect(last).toMatch(/rel="prev"[^>]*href="\/guide\/start\/"|href="\/guide\/start\/"[^>]*rel="prev"/);
		expect(last).toContain('<a class="pc-pager-next" href="/reference/config/"');
		expect(own.out("reference/config/index.html").split('<nav class="pc-pager"')[0]).not.toContain("/guide/deep/");
	});

	test("moves a whole folder, also one without a page of its own, and leaves out a folder that became empty", async () => {
		const moved = site('{ guide: ["deep"], reference: ["extra"] }');
		moved.write("content/reference/extra.md", page("Text.", "Extra"));
		await moved.build();
		expect(sidebar(moved.out("guide/start/index.html"))[0]).toBe("> Deep");
		expect(moved.out("index.html")).toContain('href="/reference/extra/"');
		const emptied = site('{ guide: ["deep/two", "deep/one"] }');
		await emptied.build();
		expect(sidebar(emptied.out("guide/start/index.html"))).toEqual([
			"Two /guide/deep/two/",
			"One /guide/deep/one/",
			"Start /guide/start/",
			"Style /guide/style/",
		]);
	});

	test("reports missing and doubled pages and unknown sections, once for all languages", async () => {
		const own = site('{ guide: ["strat", "start", "01-start"], guides: [] }', 'languages: ["en", "nl"]');
		own.write("content/nl/guide/start.md", page("Tekst.", "Begin"));
		const { diagnostics } = await own.build();
		expect(diagnostics.map(({ code, near, hint }) => [code, near, hint])).toEqual([
			["nav/missing-page", "strat", 'Did you mean "start"?'],
			["nav/twice", "01-start", undefined],
			["nav/unknown-section", "guides", 'Did you mean "guide"?'],
		]);
		expect((await check(own.root, { quiet: true })).filter(({ code }) => code.startsWith("nav/"))).toHaveLength(3);
	});

	test("takes a label for each language", async () => {
		const own = site('{ guide: [{ label: { en: "Help", nl: "Hulp" }, items: ["start"] }] }', 'languages: ["en", "nl"]');
		own.write("content/nl/guide/01-start.md", page("Tekst.", "Begin"));
		await own.build();
		expect(sidebar(own.out("guide/start/index.html"))[0]).toBe("> Help");
		expect(sidebar(own.out("nl/guide/start/index.html")).slice(0, 2)).toEqual(["> Hulp", "Begin /nl/guide/start/"]);
	});

	test("explains a wrong value", async () => {
		await expect(site('{ guide: [{ label: "Help" }] }').build()).rejects.toThrow("nav needs a list of pages, or one for each section");
	});

	test("follows a new page in dev", async () => {
		const own = site('{ guide: ["style", "late"] }');
		const server = await own.dev();
		const url = `${server.url}guide/style/`;
		expect(sidebar(await eventually(url, "Style"))[1]).toBe("Start /guide/start/");
		own.write("content/guide/late.md", page("Text.", "Late"));
		expect(sidebar(await eventually(url, "/guide/late/"))[1]).toBe("Late /guide/late/");
	});
});
