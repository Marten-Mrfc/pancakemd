import { expect, test } from "bun:test";
import { type Group, chooserLines, matching } from "../../packages/pancakemd/src/commands/choose";
import { sketch, tree } from "../../packages/pancakemd/src/commands/sketch";

const item = (name: string, note?: string) => ({ name, note, value: name, preview: () => [`about ${name}`, "a second line"] });
const groups: Group<string>[] = [
	{ title: "Sections", items: [item("blog"), item("glossary")] },
	{ title: "Languages", items: Array.from({ length: 30 }, (_, i) => item(`language ${i}`, `l${i}`)) },
];
const plain = (lines: string[]) => lines.map((line) => Bun.stripANSI(line));
const screen = { question: "What?", typed: "", at: 0, columns: 100, rows: 24 };

test("letters make the list shorter, with names that start with them first", () => {
	expect(matching([{ items: [item("the glossary"), item("glossary")] }], "glo").flatMap(({ items }) => items.map(({ name }) => name))).toEqual(["glossary", "the glossary"]);
	expect(matching(groups, "l29")).toEqual([{ title: "Languages", items: [groups[1]?.items[29] as never] }]);
	expect(matching(groups, "zz")).toEqual([]);
});

test.each([[100, 24], [60, 24], [60, 12], [200, 10], [30, 24]])("fits in a terminal of %d by %d, with the choice in sight", (columns, rows) => {
	for (const at of [0, 1, 15, 31]) {
		const lines = plain(chooserLines(groups, { ...screen, at, columns, rows }));
		expect(lines.length).toBeLessThan(rows);
		expect(Math.max(...lines.map((line) => Bun.stringWidth(line)))).toBeLessThan(columns);
		expect(lines.filter((line) => line.includes("›"))).toHaveLength(1);
	}
});

test("shows what a choice gives beside the list, and nothing when no name fits", () => {
	expect(plain(chooserLines(groups, { ...screen, at: 1 })).join("\n")).toMatch(/│ {2}about glossary/);
	expect(plain(chooserLines(groups, { ...screen, typed: "zz" })).join("\n")).toContain("Nothing with that name");
});

test("draws files and a page", () => {
	expect(plain(tree(["guide/a.md", "guide/b.md"], (file) => file.endsWith("b.md")))).toEqual(["  guide/", "    a.md", "+   b.md"]);
	expect(plain(sketch("---\ntitle: T\ndescription: D\n---\n\n<Steps>\n\n1. One\n\n   ```sh\n   run\n   ```\n\n</Steps>\n\n## Next\n", 40))).toEqual(["T", "D", "", "1. One", "", "     run", "", "Next"]);
});
