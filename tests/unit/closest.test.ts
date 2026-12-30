import { expect, test } from "bun:test";
import { closest, sameAs } from "../../packages/pancakemd/theme/closest";

const pages: [string, string][] = [
	["/docs/01-install/", "Installation"],
	["/docs/lamps/dimming/", "Dimming"],
	["/docs/lamps/groups/", "Groups"],
	["/api/", "API"],
];

test("finds a page after a typing error, a move or an old extension", () => {
	expect(closest("/docs/instal/", pages)[0]?.[1]).toBe("Installation");
	expect(closest("/guide/dimming.html", pages)[0]?.[1]).toBe("Dimming");
	expect(closest("/docs/lamps/group", pages)[0]?.[1]).toBe("Groups");
});

test("suggests nothing when nothing is close", () => {
	expect(closest("/zzz/qqq/", pages)).toEqual([]);
	expect(closest("/", pages)).toEqual([]);
});

test("knows an old address with a number, an ending or capitals for sure", () => {
	const known: [string, string][] = [["/guide/syntax/", "Syntax"], ["/guide/", "Guide"], ["/blog/notes/", "Notes"], ["/v/2.0/", "2.0"]];
	for (const path of ["/guide/01-syntax/", "/02_guide/01-syntax", "/guide/syntax.html", "/Guide/Syntax/index.html"]) {
		expect(sameAs(path, known)).toBe("/guide/syntax/");
	}
	expect(sameAs("/1-guide/", known)).toBe("/guide/");
	expect(sameAs("/guide/syntaxes/", known)).toBeUndefined();
	expect(sameAs("/blog/2024-notes/", known)).toBeUndefined();
	expect(sameAs("/guide/syntax/", [...known, ["/guide/Syntax/", "Other"]])).toBeUndefined();
});
