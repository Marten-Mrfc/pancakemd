import { expect, test } from "bun:test";
import { blocksOf, readableBy } from "../../packages/pancakemd/theme/ai-text";

test("the Markdown of a model becomes blocks, and links become text", () => {
	const text = "## Install\nRun `bun add` **now**.\nThen [read on](https://made.up/).\n\n- one\n  more\n- two\n1. first\n\n```sh\nbun run dev\n```\nDone";
	expect(blocksOf(text)).toEqual([
		{ kind: "title", text: [["Install"]] },
		{ kind: "text", text: [["Run "], ["bun add", "code"], [" "], ["now", "strong"], ["."], [" "], ["Then "], ["read on"], ["."]] },
		{ kind: "list", ordered: false, items: [[["one"], [" "], ["more"]], [["two"]]] },
		{ kind: "list", ordered: true, items: [[["first"]]] },
		{ kind: "code", text: "bun run dev" },
		{ kind: "text", text: [["Done"]] },
	]);
});

test("what is not finished yet shows as far as it is", () => {
	expect(blocksOf("Text **bo")).toEqual([{ kind: "text", text: [["Text **bo"]] }]);
	expect(blocksOf("```\nlet a")).toEqual([{ kind: "code", text: "let a" }]);
	expect(blocksOf("")).toEqual([]);
});

test("a page is cut at the end of a line, without the line for assistants", () => {
	expect(readableBy("# A\n\nAll pages of this documentation: https://x.nl/llms.txt\n\nText", 100)).toBe("# A\n\nText");
	expect(readableBy("first line\nsecond line", 15)).toBe("first line");
	expect(readableBy("x".repeat(30), 10)).toBe("x".repeat(10));
});
