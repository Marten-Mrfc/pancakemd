import { expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { isClear } from "../../packages/pancakemd/src/suggest";
import { page, testSite } from "../support/site";

const QUIET = { quiet: true, fix: true };
const codes = (problems: { code: string }[]) => problems.map(({ code }) => code).sort();

test("--fix repairs links in the way they were written, and leaves code alone", async () => {
	const site = testSite({
		"content/index.md": page("[a](./guide/setpu.md#instal) and [b](guide/setpu.md)\n[c](/guide/setup/#instal) `x`\n\n![Lamp](guide/lamp.png)\n\n```md\n[a](./guide/setpu.md#instal)\n```"),
		"content/guide/setup.md": page("## Install\n\nText"),
		"content/lamp.png": "x",
	});
	expect(await check(site.root, QUIET)).toEqual([]);
	const text = await site.read("content/index.md");
	expect(text).toContain("[a](./guide/setup.md#install) and [b](./guide/setup.md)\n[c](/guide/setup/#install)");
	expect(text).toContain("![Lamp](./lamp.png)");
	expect(text).toContain("```md\n[a](./guide/setpu.md#instal)\n```");
});

test("--fix renames components with their closing tag, directives, languages, fields and options", async () => {
	const site = testSite({
		"content/index.md": '---\ntitel: "Home"\ndescription: One: two\n---\n\n# Home\n\n<Stepz>\n\n1. One\n\n</Stepz>\n\n:::notee\nHi\n:::\n\n```javascrpt titel="a.js"\na\n```\n',
		"pancakemd.config.json": '{ "titel": "T", "sidebar": {} }',
	});
	await check(site.root, QUIET);
	const text = await site.read("content/index.md");
	expect(text).toStartWith("---\ntitle: \"Home\"\ndescription: 'One: two'\n---");
	expect(text).toContain("<Steps>\n\n1. One\n\n</Steps>");
	expect(text).toContain(":::note\n");
	expect(text).toContain('```javascript title="a.js"');
	expect(await site.read("pancakemd.config.json")).toContain('"title": "T"');
});

test("--fix moves the headings below a skipped level along, and keeps Windows line ends", async () => {
	const site = testSite({ "content/index.md": "# T\r\n\r\n## A\r\n\r\n#### B\r\n\r\n##### C\r\n\r\n#### D\r\n\r\n## E\r\n" });
	expect(await check(site.root, QUIET)).toEqual([]);
	expect(await site.read("content/index.md")).toBe("# T\r\n\r\n## A\r\n\r\n### B\r\n\r\n#### C\r\n\r\n### D\r\n\r\n## E\r\n");
});

test("--fix does not guess, and does not write without being asked", async () => {
	const body = page("[a](./setup-v3.md) <Tabz>x</Tabz>\n\n<Tabz>\n\ny\n\n</Tabz>");
	const site = testSite({ "content/index.md": body, "content/setup-v2.md": page("Text") });
	const left = await check(site.root, QUIET);
	expect(await site.read("content/index.md")).toBe(body);
	expect(codes(left)).toContain("link/missing-page");
	const typo = testSite({ "content/index.md": page("[a](./setpu.md)"), "content/setup.md": page("Text") });
	const [problem] = await check(typo.root, { quiet: true });
	expect(problem?.fix).toEqual([{ find: "./setpu.md", replace: "./setup.md" }]);
	expect(await typo.read("content/index.md")).toContain("setpu");
});

test("a file in another encoding stays as it is", async () => {
	const site = testSite({ "content/index.md": page("Text"), "content/setup.md": page("Text") });
	const bytes = Buffer.concat([Buffer.from("# Caf"), Buffer.from([0xe9]), Buffer.from("\n\n[a](./setpu.md)\n")]);
	await Bun.write(`${site.root}/content/old.md`, bytes);
	await check(site.root, QUIET);
	expect(Buffer.from(await Bun.file(`${site.root}/content/old.md`).bytes()).equals(bytes)).toBe(true);
});

test("--only reports about the files that were asked for", async () => {
	const site = testSite({ "content/index.md": page("[a](./gone-for-good.md)"), "content/guide/a.md": page("[](https://example.com)") });
	expect(codes(await check(site.root, { quiet: true, only: ["guide"] }))).toEqual(["link/no-text"]);
	expect(codes(await check(site.root, { quiet: true, only: ["index.md"] }))).toEqual(["link/missing-page"]);
	expect(check(site.root, { quiet: true, only: ["nope"] })).rejects.toThrow("no file or folder nope");
});

test("two pages with one title in a folder are reported, and not in two folders", async () => {
	const same = "# Same\n\nText\n";
	const site = testSite({ "content/index.md": page("Text"), "content/a/one.md": same, "content/a/two.md": same, "content/b/one.md": same });
	expect(codes(await check(site.root, { quiet: true }))).toEqual(["page/same-title"]);
});

test("a name is clear only without another that is as close", () => {
	expect(isClear("Stepz", "Steps", ["Steps", "Aside"])).toBe(true);
	expect(isClear("Tabz", "Tabs", ["Tabs", "Tab"])).toBe(false);
	expect(isClear("setup-v3", "setup-v2", ["setup-v2"])).toBe(false);
});
