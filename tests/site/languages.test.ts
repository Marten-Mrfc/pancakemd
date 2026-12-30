import { describe, expect, test } from "bun:test";
import { renameSync } from "node:fs";
import { join } from "node:path";
import { page, testSite } from "../support/site";

describe("interface text", () => {
	test("follows the language of the site", async () => {
		const project = testSite({
			"content/index.md": page(":::warning\nLang verhaal.\n:::"),
			"pancakemd.config.ts": 'export default { languages: ["nl"] };\n',
		});
		await project.build();
		const html = project.out("index.html");
		expect(html).toContain('<html lang="nl" dir="ltr"');
		expect(html).toContain("Waarschuwing");
		expect(html).toContain("Zoek of typ &gt; voor acties");
		expect(project.out("404.html")).toContain("Pagina niet gevonden");
		expect(project.asset("client")).not.toContain("Geen rij past bij deze antwoorden");
		expect(project.scriptText()).toContain("Geen rij past bij deze antwoorden");
	});

	test("can be changed in the config", async () => {
		const project = testSite({
			"content/index.md": page("## One\n\n## Two"),
			"pancakemd.config.ts": 'export default { text: { en: { toc: "Contents" } } };\n',
		});
		await project.build();
		expect(project.out("index.html")).toContain('aria-label="Contents"');
		expect(project.out("index.html")).not.toContain("On this page");
	});
});

test("a folder that moves while dev runs leaves every language, also when a part of it is translated", async () => {
	const site = testSite({
		"pancakemd.config.json": '{ "languages": ["en", "nl"] }',
		"content/index.md": page("Home."),
		"content/guide/one.md": page("One."),
		"content/guide/two.md": page("Two."),
		"content/nl/guide/one.md": page("Een."),
	});
	const { url } = await site.dev();
	const statusOf = async (path: string) => (await fetch(url + path)).status;
	expect(await statusOf("nl/guide/two/")).toBe(200);
	renameSync(join(site.root, "content/guide"), join(site.root, "content/manual"));
	for (let i = 0; i < 100 && (await statusOf("nl/manual/two/")) !== 200; i++) {
		await Bun.sleep(10);
	}
	expect(await Promise.all(["nl/manual/two/", "nl/guide/two/", "nl/guide/one/"].map(statusOf))).toEqual([200, 404, 200]);
});
