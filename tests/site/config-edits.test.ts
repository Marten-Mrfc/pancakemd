import { heapStats } from "bun:jsc";
import { expect, test } from "bun:test";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { clientFrom, engineFrom, workersFrom } from "../../packages/pancakemd/src/dev/handover";
import { editionOptions, openEditions } from "../../packages/pancakemd/src/editions";
import { page, testSite } from "../support/site";

test("a config with another title, links, colours or footer needs no new engine, workers or scripts", async () => {
	const site = testSite({ "content/index.md": page("Text.") });
	const madeWith = async (config: object) => {
		site.write("pancakemd.config.json", JSON.stringify(config));
		const loaded = await loadConfig(site.root);
		const [edition] = openEditions(loaded, true, []);
		return { engine: edition && engineFrom(editionOptions(edition, { images: false, drafts: true })), workers: workersFrom(loaded), client: clientFrom(loaded) };
	};
	const before = await madeWith({ title: "One" });
	expect(await madeWith({ title: "Two", links: [{ label: "Shop", href: "https://example.com" }], description: "Other", footer: { text: "Text" } })).toEqual(before);
	expect((await madeWith({ title: "One", base: "/docs/" })).engine).not.toBe(before.engine);
});

test("a home page without a title follows the name of the site while dev runs", async () => {
	const site = testSite({ "content/README.md": "Text without a heading.\n", "content/one.md": page("Text."), "pancakemd.config.json": '{ "title": "Lamp" }' });
	const { url } = await site.dev();
	const heading = async () => /<h1[^>]*>([^<]*)/.exec(await (await fetch(url)).text())?.[1]?.trim();
	expect(await heading()).toBe("Lamp");
	site.write("pancakemd.config.json", '{ "title": "Torch" }');
	for (let i = 0; i < 100 && (await heading()) !== "Torch"; i++) {
		await Bun.sleep(20);
	}
	expect(await heading()).toBe("Torch");
});

test("a site with an old config leaves the memory", async () => {
	const site = testSite({ "content/index.md": page("Text."), "pancakemd.config.json": '{ "title": "Start" }' });
	const { url } = await site.dev();
	const change = async (title: string) => {
		site.write("pancakemd.config.json", JSON.stringify({ title }));
		for (let i = 0; i < 100 && !(await (await fetch(url)).text()).includes(title); i++) {
			await Bun.sleep(10);
		}
	};
	const used = () => {
		Bun.gc(true);
		const { heapSize } = heapStats();
		return heapSize / 1e6;
	};
	await change("First");
	const before = used();
	for (let i = 0; i < 20; i++) {
		await change(`Number ${i}.`);
	}
	expect(used() - before).toBeLessThan(5);
}, 20_000);
