import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exampleNames, newSite } from "../../packages/pancakemd/src/commands/new";
import { test as testDocs } from "../../packages/pancakemd/src/commands/test";
import { build } from "../../packages/pancakemd/src/build";
import { testSite } from "../support/site";

const filesIn = (folder: string) => [...new Bun.Glob("**/*").scanSync({ cwd: folder })].map((file) => file.replaceAll("\\", "/")).sort();

/** The files in the `:::files` list of a page, as paths. */
function listed(page: string): string[] {
	const tree = /:::files\n- my-docs\/\n([\s\S]*?)\n:::/.exec(page)?.[1] ?? "";
	const folders: string[] = [];
	const files: string[] = [];
	for (const line of tree.split("\n")) {
		const [, indent = "", name = ""] = /^( *)- (\S+)/.exec(line) ?? [];
		folders.length = indent.length / 2 - 1;
		if (name.endsWith("/")) folders.push(name);
		else files.push(folders.join("") + name);
	}
	return files.sort();
}

describe("examples", () => {
	test("each one has a page in the documentation", () => {
		for (const name of exampleNames()) {
			expect(existsSync(join(import.meta.dir, `../../docs/content/examples/${name}.md`))).toBe(true);
		}
	});

	for (const name of exampleNames()) {
		test(`${name} is copied and builds without a warning`, async () => {
			const project = testSite({});
			newSite(project.root, name);
			expect(JSON.parse(readFileSync(join(project.root, "package.json"), "utf8")).dependencies.pancakemd).toBeDefined();
			const report = await build(project.root, {});
			expect(report.warnings).toEqual([]);
			expect(report.pages).toBeGreaterThan(5);
			const page = readFileSync(join(import.meta.dir, `../../docs/content/examples/${name}.md`), "utf8");
			const linked = [...page.matchAll(/pancakemd\.com\/demo\/\w+\/([^)}#\s]*)/g)].map((match) => match[1] ?? "");
			expect(linked.length).toBeGreaterThan(5);
			expect(linked.filter((path) => !existsSync(join(project.root, "dist", path, "index.html")))).toEqual([]);
		});
	}

	for (const name of exampleNames()) {
		test(`the documentation lists every file of ${name}`, () => {
			const project = testSite({});
			const before = filesIn(project.root);
			newSite(project.root, name);
			const files = filesIn(project.root).filter((file) => !before.includes(file));
			const page = readFileSync(join(import.meta.dir, `../../docs/content/examples/${name}.md`), "utf8");
			expect(listed(page)).toEqual(files);
		});
	}

	test("the code that they run gives what the page shows", async () => {
		const project = testSite({});
		newSite(project.root, "api");
		const { blocks, problems } = await testDocs(project.root, { quiet: true });
		expect([blocks, problems]).toEqual([1, []]);
	});

	test("copying never changes a file that is there", () => {
		const project = testSite({ "pancakemd.config.ts": "mine" });
		expect(() => newSite(project.root, "library")).toThrow("already there");
		expect(existsSync(join(project.root, "content"))).toBe(false);
		expect(readFileSync(join(project.root, "pancakemd.config.ts"), "utf8")).toBe("mine");
	});

	test("an unknown name lists the examples", () => {
		expect(() => newSite(testSite({}).root, "shop")).toThrow("api, handbook, helpcenter, library");
	});
});

test("the page in the picture on PancakeMD's home page is the page of the example site", async () => {
	const root = join(import.meta.dir, "../..");
	const shown = await Bun.file(join(root, "docs/content/_home/retries.md")).text();
	expect(shown).toBe(await Bun.file(join(root, "packages/pancakemd/examples/library/content/guide/retries.md")).text());
});
