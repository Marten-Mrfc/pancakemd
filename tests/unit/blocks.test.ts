import { conditionsOf, rowFits } from "../../packages/pancakemd/theme/decide-table";
import { describe, expect, test } from "bun:test";
import { hasPlatformKey, parseKeys, resolveKeys } from "../../packages/pancakemd/theme/keys";
import { compare } from "../../packages/pancakemd/theme/TableSort.client";
import { parseList } from "../../packages/pancakemd/theme/list";

describe("parseKeys", () => {
	test("joins with plus and separates with a comma", () => {
		expect(parseKeys("Ctrl+K, Ctrl+S")).toEqual([["Ctrl", "K"], ["Ctrl", "S"]]);
	});

	test("reads a literal plus and comma", () => {
		expect(parseKeys("Ctrl++")).toEqual([["Ctrl", "plus"]]);
		expect(parseKeys("Ctrl+,")).toEqual([["Ctrl", "comma"]]);
		expect(parseKeys("+")).toEqual([["plus"]]);
		expect(parseKeys(",")).toEqual([["comma"]]);
		expect(parseKeys("Ctrl++, Ctrl+-")).toEqual([["Ctrl", "plus"], ["Ctrl", "-"]]);
	});

	test("finds nothing in an empty label", () => {
		expect(parseKeys(" ")).toEqual([]);
	});

	test("changes modifiers per platform", () => {
		const names = ["Ctrl", "Alt", "T"];
		expect(resolveKeys(names).id).toBe("control alt t");
		expect(resolveKeys(names, "mac").keys.map((key) => key.symbol ?? key.text)).toEqual(["⌘", "⌥", "T"]);
		expect(resolveKeys(["Cmd", "Enter"], "other").id).toBe("control enter");
		expect(hasPlatformKey([["Mod", "K"]])).toBe(true);
	});
});

describe("parseList", () => {
	test("builds a tree and removes single paragraphs", () => {
		const html = "<p>Intro</p><ul>\n<li>One\n<ul>\n<li><strong>A</strong></li>\n</ul>\n</li>\n<li>\n<p>Two</p>\n</li>\n</ul>\n<p>End</p>";
		expect(parseList(html)).toEqual({
			before: "<p>Intro</p>",
			after: "<p>End</p>",
			ordered: false,
			items: [
				{ html: "One", items: [{ html: "<strong>A</strong>", items: [] }] },
				{ html: "Two", items: [] },
			],
		});
	});

	test("keeps lists inside other blocks as part of the item", () => {
		const html = "<ol><li>One<aside><ul><li>x</li></ul></aside></li></ol>";
		expect(parseList(html)?.items).toEqual([{ html: "One<aside><ul><li>x</li></ul></aside>", items: [] }]);
	});

	test("reads task boxes", () => {
		const html = '<ul><li><input type="checkbox" disabled checked aria-label="Done"> A</li><li><input type="checkbox" disabled> B</li></ul>';
		expect(parseList(html)?.items.map((item) => [item.html, item.checked])).toEqual([["A", true], ["B", false]]);
	});

	test("returns nothing without a list", () => {
		expect(parseList("<p>Text</p>")).toBeUndefined();
	});
});

test("sorting compares numbers by value and text by name", () => {
	expect(["1,204", "9", "$310", "-2 %"].sort(compare)).toEqual(["-2 %", "9", "$310", "1,204"]);
	expect(["b10", "B2", "a"].sort(compare)).toEqual(["a", "B2", "b10"]);
});

test("a decision table reads its questions from the cells", () => {
	const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
	const head = "<thead><tr><th>Lamps</th><th>Away</th><th>Take</th></tr></thead>";
	const table = conditionsOf(`<table>${head}<tbody>${row("few, many", "yes", "A")}${row("many", "-", "B")}</tbody></table>`);
	expect(table?.conditions.map(({ options }) => options.map(({ key }) => key))).toEqual([["few", "many"], ["yes"]]);
	expect(table?.html).toContain('<tr data-fits="few many|yes">');
	expect(rowFits("few many|yes", ["many", undefined])).toBe(true);
	expect(rowFits("few many|yes", ["many", "no"])).toBe(false);
	expect(rowFits("many|*", ["many", "no"])).toBe(true);
	expect(conditionsOf("<p>No table</p>")).toBeUndefined();
});
