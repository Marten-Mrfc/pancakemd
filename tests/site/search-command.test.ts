import { expect, spyOn, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { search } from "../../packages/pancakemd/src/commands/search";
import { page, testSite } from "../support/site";

const site = () =>
	testSite({
		"pancakemd.config.json": '{ "languages": ["en", "nl"], "base": "/docs/" }',
		"content/index.md": page("Welcome."),
		"content/guide/lamp.md": page("Turn the wheel.\n\n## Outside\n\nA porch lamp.", "Lamps"),
		"content/guide/host.md": '---\ntitle: Publishing\nsearches: [put it online, "publish"]\n---\n\nAny host.\n',
		"content/hidden.md": "---\ntitle: Secret\nsearch: false\nsearches: nothing\n---\n\nText.\n",
		"content/nl/index.md": page("Welkom."),
		"content/nl/guide/lamp.md": page("Draai aan de knop.", "Lampen"),
	});

async function printed(root: string, query: string, language?: string): Promise<unknown> {
	const log = spyOn(console, "log").mockImplementation(() => undefined);
	try {
		await search(root, query, { json: true, language });
		return JSON.parse(String(log.mock.calls.at(-1)?.[0]));
	} finally {
		log.mockRestore();
	}
}

test("shows the pages that readers find, with their files", async () => {
	const { root } = site();
	expect(await printed(root, "porch")).toEqual([{ title: "Lamps", heading: "Outside", address: "/docs/guide/lamp/#outside", file: "guide/lamp.md" }]);
	expect(await printed(root, "knop", "nl")).toEqual([{ title: "Lampen", address: "/docs/nl/guide/lamp/", file: "nl/guide/lamp.md" }]);
	expect(await printed(root, "xylophone")).toEqual([]);
	expect(search(root, "a", { json: true, language: "fr" })).rejects.toThrow('no pages in "fr"');
});

test("check --search reports words that should lead to a page and do not", async () => {
	const made = site();
	const missing = async () => (await check(made.root, { quiet: true, search: true })).filter(({ code }) => code === "search/not-found").map(({ message, file, line }) => `${file}:${line} ${message}`);
	expect(await missing()).toEqual(['guide/host.md:3 "put it online" does not find this page']);
	made.write("content/guide/host.md", "---\ntitle: Publishing\nkeywords: put it online\nsearches: [put it online, publish]\n---\n\nAny host.\n");
	expect(await missing()).toEqual([]);
});

test("without search there is nothing to try", async () => {
	const made = testSite({ "pancakemd.config.json": '{ "search": false }', "content/index.md": page("Text.") });
	expect(check(made.root, { quiet: true, search: true })).rejects.toThrow("Search is turned off");
});
