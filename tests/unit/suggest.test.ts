import { expect, test } from "bun:test";
import { nearest } from "../../packages/pancakemd/src/suggest";

test("suggests a name for a typo, and nothing for another word", () => {
	const names = ["title", "Aside", "Tabs", "Tab", "footer"];
	expect(nearest("titel", names)).toBe("title");
	expect(nearest("Asid", names)).toBe("Aside");
	expect(nearest("Tasb", names)).toBe("Tabs");
	expect(nearest("Price", names)).toBeUndefined();
	expect(nearest("Card", names)).toBeUndefined();
});
