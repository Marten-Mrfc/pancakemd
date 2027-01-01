import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { add } from "../../packages/pancakemd/src/commands/add";
import { check } from "../../packages/pancakemd/src/commands/check";
import { ABOUT } from "../../packages/pancakemd/src/commands/sections";
import { page, testSite } from "../support/site";

/** With a repository of its own, so that our CHANGELOG.md is not found. */
const HOME = { "content/index.md": page("Hello."), ".git/HEAD": "" };
const quiet = { quiet: true };

describe("add", () => {
	test("every section builds and has no problems", async () => {
		const site = testSite(HOME);
		const added = await add(site.root, Object.keys(ABOUT), quiet);
		expect(added.map(({ address }) => address)).toEqual(Object.keys(ABOUT).map((name) => `/${name}/`));
		expect(await check(site.root, { quiet: true, writing: true })).toEqual([]);
		expect((await site.build()).warnings).toEqual([]);
		for (const { address } of added) {
			expect(site.out(`${address.slice(1)}index.html`)).not.toContain("{{");
		}
		expect(site.out("blog/index.html")).toContain("Our first post");
		expect(site.out("index.html")).toContain('href="/blog/"');
	}, 20_000);

	test("the changelog shows the file of the project, also from a docs folder", async () => {
		const site = testSite({ "CHANGELOG.md": "# Changelog\n\n## [2.4.0] - 2026-12-18\n\n### Added\n\n- Export to CSV\n", ".git/HEAD": "", "docs/content/index.md": page("Hello.") });
		const [added] = await add(join(site.root, "docs"), ["changelog"], quiet);
		expect(added?.changelog).toBe(join(site.root, "CHANGELOG.md"));
		expect(await site.read("docs/content/changelog.md")).toContain('::include{file="../../CHANGELOG.md"}');
		expect(await check(join(site.root, "docs"), quiet)).toEqual([]);
	});

	test("writes nothing when one of the sections is there or not known", async () => {
		const site = testSite({ ...HOME, "content/03-Blog.md": page("Mine."), "content/openapi.yaml": "openapi: 3.1.0\ninfo: { title: Shop, version: '1' }\npaths: {}\n" });
		await expect(add(site.root, ["faq", "blog"], quiet)).rejects.toThrow("/blog/ is on your site already");
		await expect(add(site.root, ["faq", "api"], quiet)).rejects.toThrow("/api/ is on your site already");
		await expect(add(site.root, ["faq", "glosary"], quiet)).rejects.toThrow("Did you mean");
		expect(existsSync(join(site.root, "content/faq.md"))).toBe(false);
	});

	test("takes sections from a shared theme, which win over ours", async () => {
		const site = testSite({
			...HOME,
			"pancakemd.config.ts": 'export default { extends: "./theme" };',
			"theme/sections/01-incident.md": "---\ntitle: Incident\ndate: {{today}}\n---\n\n{{other}}\n",
			"theme/sections/blog/index.md": page("News of Acme.", "News"),
		});
		await add(site.root, ["incident", "blog"], quiet);
		expect(await site.read("content/incident.md")).toMatch(/date: \d{4}-\d\d-\d\d\n---\n\n\{\{other\}\}/);
		expect(await site.read("content/blog/index.md")).toContain("News of Acme.");
		expect(existsSync(join(site.root, "content/blog/first-post.md"))).toBe(false);
	});
});
