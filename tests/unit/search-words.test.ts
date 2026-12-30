import { describe, expect, test } from "bun:test";
import { distance, stems, words } from "../../packages/pancakemd/theme/search-words";
import cases from "../support/search-words.json";

describe("words", () => {
	test.each(cases as [string, string[]][])("%s", (text, expected) => {
		expect(words(text).map((word) => word.term)).toEqual(expected);
	});

	test("knows where each word is", () => {
		const text = "De crème, dimLamp";
		expect(words(text).map(({ start, end }) => text.slice(start, end))).toEqual(["De", "crème", "dimLamp", "dimLamp", "dimLamp"]);
	});
});

test.each([
	["lamps", "lamp"],
	["batteries", "battery"],
	["dimmed", "dim"],
	["configuring", "configure"],
	["lampen", "lamp"],
	["ramen", "raam"],
	["huizen", "huis"],
	["brieven", "brief"],
	["knoppen", "knop"],
])("%s and %s share a stem", (a, b) => {
	expect(stems(a).some((stem) => stems(b).includes(stem))).toBe(true);
});

test.each([
	["bus", "business"],
	["class", "clas"],
	["string", "str"],
])("%s and %s do not", (a, b) => {
	expect(stems(a).some((stem) => stems(b).includes(stem))).toBe(false);
});

test("distance counts edits, swaps and unfinished words", () => {
	expect(distance("lamp", "lamp", 2)).toBe(0);
	expect(distance("lmap", "lamp", 2)).toBe(1);
	expect(distance("confguration", "configuration", 2)).toBe(1);
	expect(distance("confg", "configuration", 2, true)).toBe(1);
	expect(distance("lamp", "window", 2)).toBe(3);
});
