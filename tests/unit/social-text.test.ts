import { expect, test } from "bun:test";
import { textWidth, wrapText } from "../../packages/pancakemd/theme/social-text";

test("lines fit the width", () => {
	const lines = wrapText("How to install the lamp controller on every machine in the building", 76, 1040, 3);
	expect(lines.length).toBe(3);
	expect(lines.every((line) => textWidth(line, 76) <= 1040)).toBe(true);
	expect(lines.join(" ")).toBe("How to install the lamp controller on every machine in the building");
});

test("the rest becomes an ellipsis", () => {
	const lines = wrapText("word ".repeat(60), 32, 400, 2);
	expect(lines).toHaveLength(2);
	expect(lines[1]).toEndWith("…");
	expect(textWidth(lines[1] ?? "", 32)).toBeLessThanOrEqual(400);
});

test("long words and languages without spaces break anywhere", () => {
	expect(wrapText("x".repeat(100), 50, 300, 9).every((line) => textWidth(line, 50) <= 300)).toBe(true);
	expect(wrapText("日本語".repeat(10), 50, 300, 9).map((line) => [...line].length)).toEqual([6, 6, 6, 6, 6]);
	expect(wrapText("", 50, 300, 2)).toEqual([""]);
});
