import { describe, expect, test } from "bun:test";
import { eventually, page, testSite } from "../support/site";

/** A fresh start may give a page before its script is ready, and then there is no version in that address yet. */
const withoutVersions = (html: string, url: string) => html.replaceAll(url, "/").replace(/\?v=\w+"/g, '"');

describe("dev server", () => {
	test("serves edits, new pages and removed pages", async () => {
		const project = testSite({ "content/docs/index.md": page("First.", "Docs"), "content/index.md": page("Hi.") });
		const { url } = await project.dev();
		expect(await (await fetch(`${url}docs/`)).text()).toContain("First.");

		project.write("content/docs/index.md", page("Second.", "Docs"));
		await eventually(`${url}docs/`, "Second.");

		project.write("content/docs/new.md", page("Fresh.", "New page"));
		await eventually(`${url}docs/new/`, "Fresh.");
		await eventually(`${url}docs/`, "New page");

		project.remove("content/docs/new.md");
		await eventually(`${url}docs/new/`, "Page not found");
	});

	test("search, Markdown copies and lists of pages follow an edit, and pictures are there without them", async () => {
		const project = testSite({
			"content/index.md": page("Hi."),
			"content/guide/index.md": page("Walnut.", "Guide"),
			"content/guide/lamp.svg": "<svg/>",
			"content/guide/lamps.json": '{"lamps":1}',
			"pancakemd.config.ts": 'export default { site: "https://lamps.dev" };\n',
		});
		const { url } = await project.dev();
		const get = async (path: string) => (await fetch(url + path)).text();
		expect(await get("guide/index.md")).toContain("Walnut.");
		const { version } = JSON.parse(await get("search/index.json")) as { version: string };
		expect(await get("search/words.txt")).toContain("walnut");
		expect(await get("llms.txt")).toContain("Guide");
		expect(await get("sitemap.xml")).toContain("https://lamps.dev/guide/");

		project.write("content/guide/index.md", page("Chestnut.", "Handbook"));
		await eventually(`${url}guide/`, "Chestnut.");
		expect(await get("guide/index.md")).toContain("Chestnut.");
		expect(JSON.parse(await get("search/index.json")).version).not.toBe(version);
		expect(await get("search/words.txt")).toContain("chestnut");
		expect(await get("llms-full.txt")).toContain("Handbook");
		expect(await get("guide/lamp.svg")).toBe("<svg/>");
		expect(await get("guide/lamps.json")).toBe('{"lamps":1}');
		expect((await fetch(`${url}guide/none.md`)).status).toBe(404);
	});

	test("reloads an edited component and survives a broken one", async () => {
		const component = (text: string) => `export default () => <b>${text}</b>;\n`;
		const project = testSite({ "content/index.mdx": page("<Probe />"), "components/Probe.tsx": component("one") });
		const { url } = await project.dev();
		await eventually(url, ">one</b>");
		project.write("components/Probe.tsx", "export default () => <b>;\n");
		await Bun.sleep(300);
		await eventually(url, ">one</b>");
		project.write("components/Probe.tsx", component("two"));
		await eventually(url, ">two</b>");
	});

	test("a component edit gives the same page as a fresh start, whatever was prepared before it", async () => {
		const project = testSite({
			"content/index.mdx": page("<Probe />"),
			"content/guide/index.md": "---\ntitle: Guide\nicon: star\n---\n\nText.\n",
			"content/guide/one.md": "---\ntitle: One\nbadge: new\nicon: rocket\n---\n\n<Probe />\n",
			"components/Probe.tsx": "export default () => <b>0</b>;\n",
		});
		const { url } = await project.dev();
		await eventually(`${url}guide/one/`, ">0</b>");
		const probe = (text: string): [string, string] => ["components/Probe.tsx", `export default () => <b>${text}</b>;\n`];
		const changes: [file: string, text: string, shows: string][] = [
			[...probe("1"), ">1</b>"],
			["content/guide/two.md", page("Text.", "Second page"), "Second page"],
			[...probe("2"), ">2</b>"],
			["components/Badge.tsx", "export default ({ label }) => <em>own {label}</em>;\n", "own new"],
			["components/icons/rocket.svg", '<svg viewBox="0 0 9 9"><path d="M1 2h3"/></svg>', "M1 2h3"],
			[...probe("3"), ">3</b>"],
			["components/icons/rocket.svg", '<svg viewBox="0 0 9 9"><path d="M5 6h7"/></svg>', "M5 6h7"],
			["components/Sidebar.tsx", "export default ({ items }) => <p>{items.length} own items</p>;\n", "own items"],
			[...probe("4"), ">4</b>"],
		];
		for (const [file, text, shows] of changes) {
			await Bun.sleep(150);
			project.write(file, text);
			const html = await eventually(`${url}guide/one/`, shows);
			const fresh = await project.dev();
			const expected = await (await fetch(`${fresh.url}guide/one/`)).text();
			await fresh.stop();
			expect(withoutVersions(html, url), file).toBe(withoutVersions(expected, fresh.url));
		}
	}, 30_000);

	test("the browser keeps styles and scripts until they change", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "components/Footer.css": "footer { color: teal }\n" });
		const { url } = await project.dev();
		const address = async (file: string) => (await eventually(url, `${file}?v=`)).match(new RegExp(`/(_pancakemd/${file}\\?v=\\w+)"`))?.[1] ?? "";
		const caching = async (path: string) => (await fetch(`${url}${path}`)).headers.get("cache-control");
		await fetch(`${url}_pancakemd/client.js`);
		const [style, script] = [await address("own.css"), await address("client.js")];
		expect(await caching(style)).toContain("immutable");
		expect(await caching(script)).toContain("immutable");
		expect(await caching("_pancakemd/client.js")).toBe("no-cache");
		project.write("components/Footer.css", "footer { color: navy }\n");
		await eventually(`${url}_pancakemd/own.css`, "navy");
		expect(await caching(style)).toBe("no-cache");
		expect(await address("own.css")).not.toBe(style);
		expect(await address("client.js")).toBe(script);
	});

	test("an unknown address is a 404 page", async () => {
		const project = testSite({ "content/index.md": page("Hi.") });
		const { url } = await project.dev();
		const response = await fetch(`${url}missing/`);
		expect(response.status).toBe(404);
		expect(response.headers.get("content-type")).toContain("text/html");
	});
});
