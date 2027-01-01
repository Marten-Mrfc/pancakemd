import { expect, test } from "bun:test";
import { move, withRedirect } from "../../packages/pancakemd/src/commands/move";
import { type TestSite, page, testSite } from "../support/site";

const quiet = { quiet: true };

function site(extra: Record<string, string> = {}): TestSite {
	return testSite({
		"pancakemd.config.json": '{ "languages": ["en", "nl"], "nav": { "guide": ["setup", "faq"] }, "footer": { "columns": [{ "title": "More", "links": [{ "label": "Setup", "href": "/guide/setup/" }] }] } }',
		"content/index.md": page("[Setup](./guide/setup.md#first), [same](guide/setup), [address](/guide/setup/) and [faq](guide/faq.md).\n\n`[code](guide/setup.md)`\n\n```md\n[code](guide/setup.md)\n```\n\n[ref]: ./guide/setup.md\n\n[Ref][ref]"),
		"content/guide/setup.md": page('## First\n\n[Home](../index.md), [faq](./faq.md), [here](#first)\n\n![Lamp](../lamp.svg)\n\n```sh file="../../samples/run.sh"\n```', "Setup"),
		"content/guide/faq.md": page("[Setup](setup.md)", "Questions"),
		"content/nl/index.md": page("[Setup](./guide/setup.md)"),
		"content/nl/guide/setup.md": page("## First\n\n[Home](../index.md)", "Opzetten"),
		"content/lamp.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
		"samples/run.sh": "echo one",
		...extra,
	});
}

test("a page moves with its translation, and every link follows", async () => {
	const made = site();
	const result = await move(made.root, "guide/setup.md", "start/new/install", quiet);
	expect(result.problems.filter(({ code }) => !code.startsWith("nav/"))).toEqual([]);
	expect(result.moved).toEqual([["guide/setup.md", "start/new/install.md"], ["nl/guide/setup.md", "nl/start/new/install.md"]]);
	const home = await made.read("content/index.md");
	expect(home).toContain("[Setup](./start/new/install.md#first), [same](start/new/install), [address](/start/new/install/) and [faq](guide/faq.md).");
	expect(home).toContain("`[code](guide/setup.md)`\n\n```md\n[code](guide/setup.md)\n```\n\n[ref]: ./start/new/install.md");
	const moved = await made.read("content/start/new/install.md");
	expect(moved).toContain("redirectFrom: /guide/setup/\n---");
	expect(moved).toContain('[Home](../../index.md), [faq](../../guide/faq.md), [here](#first)\n\n![Lamp](../../lamp.svg)\n\n```sh file="../../../samples/run.sh"');
	expect(await made.read("content/guide/faq.md")).toContain("[Setup](../start/new/install.md)");
	expect(await made.read("content/nl/index.md")).toContain("[Setup](./start/new/install.md)");
	expect(await made.read("content/nl/start/new/install.md")).toContain("redirectFrom: /guide/setup/");
	expect(await made.read("pancakemd.config.json")).toContain('"href": "/start/new/install/"');
});

test("a folder gets another name, also in the sidebar of the config", async () => {
	const made = site();
	const result = await move(made.root, "guide", "handbook", quiet);
	expect(result.problems).toEqual([]);
	expect(result.redirects).toEqual(["/guide/faq/", "/guide/setup/", "/nl/guide/setup/"]);
	expect(await made.read("pancakemd.config.json")).toContain('"nav": { "handbook": ["setup", "faq"] }');
	expect(await made.read("content/handbook/setup.md")).toContain("[faq](./faq.md)");
});

test("a page that gets another name keeps its place in the sidebar, and can move back", async () => {
	const made = site();
	expect((await move(made.root, "guide/setup.md", "guide/install.md", quiet)).problems).toEqual([]);
	expect(await made.read("pancakemd.config.json")).toContain('"guide": ["install", "faq"]');
	expect((await move(made.root, "guide/install.md", "guide/setup.md", quiet)).problems).toEqual([]);
	expect(await made.read("content/guide/setup.md")).toContain("redirectFrom: /guide/install/\n");
});

test("nothing is overwritten, and nothing leaves the content folder", async () => {
	const made = site();
	expect(move(made.root, "guide/setup.md", "guide/faq.md", quiet)).rejects.toThrow("There already is a file guide/faq.md");
	expect(move(made.root, "guide", "guide/more", quiet)).rejects.toThrow("cannot move into itself");
	expect(move(made.root, "guide/setup.md", "../out.md", quiet)).rejects.toThrow("is not in");
	expect(move(made.root, "guide/nothing.md", "x.md", quiet)).rejects.toThrow("There is no page or folder");
});

test("old addresses are kept in every way to write them", () => {
	const text = (field: string) => `---\ntitle: A\n${field}---\n\nText.`;
	expect(withRedirect(text("redirectFrom: /a/\n"), "/b/", "/c/")).toBe(text("redirectFrom: [/a/, /b/]\n"));
	expect(withRedirect(text("redirectFrom:\n  - /a/\n  - '/c'\ndraft: true\n"), "/b/", "/c/")).toBe(text("redirectFrom: [/a/, /b/]\ndraft: true\n"));
	expect(withRedirect("# A", "/b/", "/c/")).toBe("---\nredirectFrom: /b/\n---\n\n# A");
});

test("links with only the name of a page follow it", async () => {
	const made = testSite({
		"content/index.md": page("[[Setup]], [[setup#First|go]], [[deep/faq]] and [[read this|Setup]].\n\n`[[Setup]]` [[Nowhere|Setup]]"),
		"content/guide/Setup.md": page("## First\n\n[[faq]]", "Setup"),
		"content/deep/faq.md": page("Text", "Questions"),
	});
	const result = await move(made.root, "guide/Setup.md", "start/Install.md", quiet);
	expect(result.problems).toEqual([]);
	expect(result.links).toBe(4);
	expect(await made.read("content/index.md")).toContain("[[Install]], [[Install#First|go]], [[deep/faq]] and [[read this|Install]].\n\n`[[Setup]]` [[Nowhere|Install]]");
	expect(await made.read("content/start/Install.md")).toContain("[[faq]]");
	await move(made.root, "deep", "low", quiet);
	expect(await made.read("content/index.md")).toContain("[[low/faq]]");
});
