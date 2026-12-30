import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { type TestSite, eventually, page, testSite } from "../support/site";

function git(site: TestSite, ...args: string[]): string {
	const user = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
	const result = Bun.spawnSync(["git", ...user, ...args], { cwd: site.root });
	if (!result.success) {
		throw new Error(result.stderr.toString());
	}
	return result.stdout.toString();
}

function commit(site: TestSite): void {
	git(site, "add", "-A");
	git(site, "commit", "-qm", "docs");
}

/** Version 1.0 is a tag; the content folder is version 2.0 with a Dutch translation of one page. */
function versionedSite(config = ""): TestSite {
	const site = testSite({
		".gitignore": "node_modules\ndist\n",
		"content/index.md": page("The first version. [Setup](guide/setup.md)"),
		"content/guide/setup.md": page("```sh file=\"../../samples/run.sh\"\n```\n\n[Gone](./gone.md)", "Setup one"),
		"content/guide/old.md": page("Removed later.", "Old way"),
		"samples/run.sh": "echo one",
	});
	git(site, "init", "-q");
	commit(site);
	git(site, "tag", "v1.0");
	site.remove("content/guide/old.md");
	site.write("content/guide/setup.md", page("Now with [more](./more.md).", "Setup two"));
	site.write("content/guide/more.md", page("![Dot](../dot.svg)", "More"));
	site.write("content/dot.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>');
	site.write("content/nl/guide/setup.md", page("Nu met [meer](./more.md).", "Installeren"));
	site.write("samples/run.sh", "echo two");
	site.write(
		"pancakemd.config.ts",
		`export default { site: "https://x.dev", languages: ["en", "nl"], versions: [{ label: "2.0" }, "v1.0"], ${config} };`,
	);
	commit(site);
	return site;
}

test("a translation can use files and images that only it mentions, and has its own redirects", async () => {
	const site = testSite({
		"content/index.md": page("Home."),
		"content/guide/a.md": page("Text.", "A"),
		"content/guide/only.svg": "<svg/>",
		"content/nl/guide/a.md": "---\ntitle: A\nredirectFrom: /oud/\n---\n\n![Alleen](../../guide/only.svg)\n",
		"pancakemd.config.ts": 'export default { languages: ["en", "nl"] };',
	});
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	expect(site.out("nl/guide/a/index.html")).toContain('src="/guide/only.svg"');
	expect(site.out("guide/only.svg")).toBe("<svg/>");
	expect(site.out("nl/oud/index.html")).toContain('<p>Deze pagina staat nu op <a href="/nl/guide/a/">');
	expect(site.out("_headers")).toContain("/nl/llms.txt\n");
	expect(site.out("_redirects")).toContain("/nl/oud/ /nl/guide/a/ 301");
	expect((await check(site.root, { quiet: true })).map(({ message }) => message)).toEqual([]);
});

describe("a site with versions and languages", () => {
	test("is built from the content folder and from git", async () => {
		const site = versionedSite();
		const report = await site.build();
		expect(report.warnings).toEqual([]);
		expect(report.pages).toBe(9);

		const setup = site.out("guide/setup/index.html");
		expect(setup).toContain('href="/1.0/guide/setup/"');
		expect(setup).toContain('href="/nl/guide/setup/"');
		expect(setup).not.toContain("pc-notice");
		expect(site.out("guide/more/index.html")).toContain("Does not have this page");

		const old = site.out("1.0/guide/setup/index.html");
		expect(old).toContain("This is the documentation of version 1.0.");
		expect(old).toContain("Read this page for 2.0");
		expect(old).toMatch(/echo<\/span>[^\n]*one/);
		expect(old).toMatch(/src="\/_pancakemd\/assets\/parts-\w+\/client\.js"/);
		expect(site.out("1.0/guide/old/index.html")).toContain("Go to 2.0");
		expect(site.out("1.0/guide/setup.md")).toContain("**This is the documentation of version 1.0.**");
		expect(site.out("guide/setup.md")).not.toContain("documentation of version");
		expect(site.out("llms.txt")).toContain("- [1.0, English](https://x.dev/1.0/llms.txt)");
		expect(existsSync(join(site.root, "dist/1.0/sitemap.xml"))).toBe(false);
		expect(existsSync(join(site.root, "dist/1.0/nl"))).toBe(false);
		expect(git(site, "status", "--short")).toBe("");
	});

	test("shows the original where a translation is missing", async () => {
		const site = versionedSite();
		await site.build();
		const more = site.out("nl/guide/more/index.html");
		expect(more).toContain('<html lang="nl"');
		expect(more).toContain('<h1 lang="en" dir="ltr">More</h1>');
		expect(more).toContain("Deze pagina is nog niet vertaald");
		expect(more).toContain('src="/dot.svg"');
		const texts = /src="\/([^"]+\/text\.nl\.js)"/.exec(more)?.[1] ?? "";
		expect(existsSync(join(site.root, "dist/nl/dot.svg"))).toBe(false);
		expect(site.out(texts)).toContain("Gekopieerd");
		expect(site.out("nl/404.html")).toContain("Pagina niet gevonden");

		expect(more).toContain('<link rel="canonical" href="https://x.dev/guide/more/">');
		expect(more).not.toContain('rel="alternate" hreflang');
		const setup = site.out("nl/guide/setup/index.html");
		expect(setup).toContain('<link rel="alternate" hreflang="en" href="https://x.dev/guide/setup/">');
		expect(setup).toContain('<link rel="alternate" hreflang="nl" href="https://x.dev/nl/guide/setup/">');
		expect(setup).toContain('<link rel="alternate" hreflang="x-default" href="https://x.dev/guide/setup/">');

		const map = site.out("sitemap.xml");
		expect(map).toContain("https://x.dev/nl/guide/setup/");
		expect(map).not.toContain("https://x.dev/nl/guide/more/");
		expect(map).not.toContain("https://x.dev/1.0/");
		expect(existsSync(join(site.root, "dist/nl/sitemap.xml"))).toBe(false);
	});

	test("keeps only the commits that are in use", async () => {
		const site = versionedSite();
		await site.build();
		const cache = join(site.root, "node_modules/.cache/pancakemd/versions");
		const [first] = readdirSync(cache);
		git(site, "tag", "-f", "v1.0");
		await site.build();
		expect(readdirSync(cache)).toHaveLength(1);
		expect(readdirSync(cache)).not.toContain(first);
	});

	test("mistakes say what to do", async () => {
		const site = versionedSite();
		const config = (text: string) => site.write("pancakemd.config.ts", `export default { ${text} };`);
		config('versions: [{ label: "2.0" }, "v7"]');
		await expect(site.build()).rejects.toThrow('no tag, branch or commit "v7"');
		config('versions: [{ label: "2.0" }, { label: "guide", ref: "v1.0" }]');
		await expect(site.build()).rejects.toThrow("where your content already has a folder");
		config('versions: [{ label: "2.0" }, { label: "1.0", ref: "v1.0", content: "docs" }]');
		await expect(site.build()).rejects.toThrow("has no folder docs");
		config('languages: ["en", "de"]');
		expect((await site.build()).warnings.join()).toContain("there is no translation in de yet");
	});
});

test("dev follows translations and opens old versions", async () => {
	const site = versionedSite();
	const { url } = await site.dev();
	expect(await eventually(`${url}nl/guide/more/`, "nog niet vertaald")).toContain("More");
	site.write("content/nl/guide/more.md", page("Alles.", "Meer"));
	expect(await eventually(`${url}nl/guide/more/`, "Alles.")).not.toContain("nog niet vertaald");
	expect(await eventually(`${url}guide/more/`, "Nederlands")).not.toContain("Not translated");
	site.write("content/index.md", page("Changed start."));
	await eventually(`${url}nl/`, "Changed start.");

	const missing = await fetch(`${url}1.0/guide/more/`, { redirect: "manual" });
	expect(missing.headers.get("location")).toBe("/1.0/");
	expect(await (await fetch(`${url}1.0/guide/old/`)).text()).toContain("Removed later.");
	expect((await fetch(`${url}1.0/guide/more/`)).status).toBe(404);
	expect(await (await fetch(`${url}_pancakemd/text.nl.js`)).text()).toContain("Gekopieerd");
});

test("dev starts without a version that git does not have", async () => {
	const site = versionedSite();
	site.write("pancakemd.config.ts", 'export default { versions: [{ label: "2.0" }, "v7"] };');
	const { url } = await site.dev();
	expect(await (await fetch(url)).text()).toContain("The first version.");
});
