import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { testSite } from "../support/site";

const ROOT = join(import.meta.dir, "../..");
const SKILL = readFileSync(join(ROOT, "skills/pancakemd/SKILL.md"), "utf8");

test("what the skill for assistants tells them to write has no problems", async () => {
	const samples = [...SKILL.matchAll(/^(`{3,})md\n([\s\S]*?)^\1$/gm)].map(([, , sample]) => sample ?? "");
	expect(samples.length).toBeGreaterThan(4);
	const pages = samples.map((sample, i): [string, string] => [
		`content/${i}.md`,
		sample.startsWith("---") ? sample : `---\ntitle: Sample ${i}\n---\n\n## Requirements\n\n${sample}`,
	]);
	const site = testSite({ "content/index.md": "# Home\n", ...Object.fromEntries(pages) });
	expect(await check(site.root, { quiet: true })).toEqual([]);
});

test("the pages that the skill leads to exist", () => {
	const routes = [...SKILL.matchAll(/https:\/\/pancakemd\.com\/(\S+)\.md\b/g)].map(([, route]) => route ?? "");
	const files = [...new Bun.Glob("**/*.md").scanSync(join(ROOT, "docs/content"))].map((file) => file.replaceAll("\\", "/").replace(/(^|\/)\d+-/g, "$1").replace(/\.md$/, ""));
	expect(routes.length).toBeGreaterThan(3);
	expect(routes.filter((route) => !files.includes(route))).toEqual([]);
});
