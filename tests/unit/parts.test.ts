import { expect, test } from "bun:test";
import { changeBetween, takeApart, wholeRegions } from "../../packages/pancakemd/src/dev/parts";

const document = (text: string, { title = "Lamp", extra = "", sidebar = "<ul></ul>" } = {}) =>
	`<!doctype html><html><head><title>${title}</title></head><body><nav data-pc-region="sidebar">${sidebar}</nav>` +
	`<main data-pc-region="main"><h1>${title}</h1><div class="pc-content">${text}</div>${extra}</main><footer>End</footer></body></html>`;
const change = (before: string, after: string, options = { code: false, inBlocks: true }) => changeBetween(takeApart(before), takeApart(after), options);

test("only the blocks that changed go to the browser", () => {
	const before = document("<p>One</p>\n<ul><li>A</li></ul>\n<p>Two</p>\n<p>Three</p>\n");
	const after = document("<p>One</p>\n<ul><li>A</li></ul>\n<p>2</p>\n<pre>new</pre>\n<p>Three</p>\n");
	expect(change(before, after)).toEqual({
		regions: [],
		blocks: { at: 2, rest: 1, before: "<p>Two</p>\n", after: "<p>2</p>\n<pre>new</pre>\n" },
	});
	expect(change(before, before)).toBeUndefined();
});

test("a new title comes without the text", () => {
	const blocks = "<p>One</p><p>Two</p>";
	expect(change(document(blocks), document(blocks, { title: "Light" }))).toEqual({
		regions: [
			{ name: "main", before: '<h1>Lamp</h1><div class="pc-content"></div>', after: '<h1>Light</h1><div class="pc-content"></div>' },
		],
		blocks: { at: 2, rest: 0, before: "", after: "" },
	});
});

test("the first and the last block can come and go", () => {
	const [none, one, two] = ["", "<p>1</p>", "<p>0</p><p>1</p>"].map((text) => document(text)) as [string, string, string];
	expect(change(none, one)?.blocks).toEqual({ at: 0, rest: 0, before: "", after: "<p>1</p>" });
	expect(change(one, two)?.blocks).toEqual({ at: 0, rest: 1, before: "", after: "<p>0</p>" });
	expect(change(two, none)?.blocks).toEqual({ at: 0, rest: 0, before: "<p>0</p><p>1</p>", after: "" });
});

test("a text inside the text is one block, and a second one is a part of the page around it", () => {
	const inner = (word: string) => `<p>1</p><section><div class="pc-content"><p>${word}</p><p>b</p></div></section>`;
	const after = document(inner("c"), { extra: '<div class="pc-content"><p>later</p></div>' });
	const { regions, blocks } = change(document(inner("a")), after) ?? {};
	expect(blocks).toMatchObject({ at: 1, rest: 0 });
	expect(regions?.[0]?.after).toBe('<h1>Lamp</h1><div class="pc-content"></div><div class="pc-content"><p>later</p></div>');
	expect(change(document(""), after)?.regions[0]?.after).not.toContain("<!--");
});

test("the text comes whole when a component around it may have changed, and for a tab that lost track", () => {
	const [before, after] = [document("<p>1</p>"), document("<p>2</p>", { extra: "<p>below</p>" })];
	const whole = [{ name: "main", before: '<h1>Lamp</h1><div class="pc-content"><p>1</p></div>', after: '<h1>Lamp</h1><div class="pc-content"><p>2</p></div><p>below</p>' }];
	expect(change(before, after, { code: true, inBlocks: true })).toEqual({ regions: whole, blocks: undefined });
	expect(change(before, after, { code: false, inBlocks: false })).toEqual({ regions: whole, blocks: undefined });
	expect(wholeRegions(takeApart(after)).regions).toEqual([
		{ name: "sidebar", before: "", after: "<ul></ul>" },
		{ name: "main", before: "", after: whole[0]?.after ?? "" },
	]);
});

test("a change outside of the regions comes with the whole body", () => {
	const before = document("<p>1</p>");
	const after = before.replace("End", "The end");
	expect(change(before, after)?.regions).toEqual([]);
	expect(change(before, after)?.body?.after).toContain('<div class="pc-content"><p>1</p></div></main><footer>The end</footer>');
});
