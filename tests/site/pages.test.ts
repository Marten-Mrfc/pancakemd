import { expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { eventually, page, testSite } from "../support/site";

const about = (title: string, more = "") => `---\ntitle: ${title}\ndescription: About ${title}.\n${more}---\n\nText.\n`;
const files = {
	"content/index.md": page("::pages", "Home"),
	"content/guide/index.md": page("::pages\n\n::pages{from=./deep/index.md cols=3}", "Guide"),
	"content/guide/02-b.md": about("Second"),
	"content/guide/01-a b.md": about("First", "icon: rocket\n"),
	"content/guide/hidden.md": about("Hidden", "sidebar: false\n"),
	"content/guide/draft.md": about("Draft", "draft: true\n"),
	"content/guide/deep/index.md": about("Deep"),
	"content/guide/deep/x.md": about("Deepest"),
	"content/guide/03-loose/y.md": about("In a folder without a page"),
	"content/guidebook/index.md": about("Another section"),
	"content/404.md": page("Gone.", "Not here"),
	"pancakemd.config.ts": 'export default { base: "/docs/" };',
};

const cards = (html: string) => [...html.matchAll(/<p class="pc-card-title"><a href="([^"]*)">([^<]*)/g)].map(([, href, title]) => `${title} ${href}`);
const guide = ["First /docs/guide/a-b/", "Second /docs/guide/b/", "Loose /docs/guide/loose/y/", "Deep /docs/guide/deep/"];

test("lists the pages of a folder in the order of the sidebar", async () => {
	const site = testSite(files);
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const html = site.out("guide/index.html");
	expect(cards(html)).toEqual([...guide, "Deepest /docs/guide/deep/x/"]);
	expect(html).toContain("<p>About First.</p>");
	expect(cards(site.out("index.html"))).toEqual(["Guide /docs/guide/", "Another section /docs/guidebook/"]);
	expect(site.out("guide/index.md")).toContain("- [Second](/docs/guide/b.md): About Second.");
	expect(site.out("guide/index.md")).toContain("- [First](/docs/guide/a-b.md): About First.");
});

test("a folder without pages is a warning", async () => {
	const site = testSite({ "content/index.md": page("::pages{from=/nope}") });
	expect((await check(site.root, { quiet: true })).map(({ message }) => message)).toEqual(["::pages found no pages in /nope/"]);
});

test("a new page and a new title show up in dev", async () => {
	const site = testSite(files);
	const { url } = await site.dev();
	await eventually(`${url}guide/`, "Second");
	site.write("content/guide/04-new.md", about("Fresh"));
	await eventually(`${url}guide/`, "About Fresh");
	site.write("content/guide/04-new.md", about("Renamed"));
	expect(cards(await eventually(`${url}guide/`, "About Renamed"))).toContain("Renamed /docs/guide/new/");
});
