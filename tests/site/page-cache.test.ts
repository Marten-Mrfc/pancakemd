import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "pancakemd/api";
import { type TestSite, page, testSite } from "../support/site";

const PAGES = {
	"content/index.md": page("Hello."),
	"content/guide/one.md": page("One.\n\n```ts\nconst lamp = 'desk, hall, porch, attic, kitchen, garden, garage and cellar';\n```", "One"),
	"content/guide/two.md": page("Two.\n\n:::tip\nMind the step.\n:::", "Two"),
	"content/guide/three.md": page("Three.", "Three"),
	"pancakemd.config.ts": 'export default { title: "Lamp", site: "https://lamp.example", socialImages: true };\n',
};

function filesIn(folder: string): Record<string, string> {
	const names = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => statSync(join(folder, name)).isFile());
	return Object.fromEntries(names.sort().map((name) => [name, Bun.hash(readFileSync(join(folder, name))).toString(36)]));
}

/** Builds twice, with and without what the last build left, and gives how many pages stayed. */
async function unchanged(site: TestSite): Promise<number> {
	const { unchanged, warnings } = await site.build();
	const clean = await build(site.root, { quiet: true, workers: 1, clean: true, out: join(site.root, "clean") });
	expect(clean.unchanged).toBe(0);
	expect(filesIn(join(site.root, "dist"))).toEqual(filesIn(join(site.root, "clean")));
	expect(warnings).toEqual(clean.warnings);
	return unchanged;
}

/** Many builds in one test take 2 to 4 seconds on a quiet server, and more than 5 on a busy one. */
const MANY_BUILDS = 20_000;

describe("pages of the last build", () => {
	test("stay when nothing changed, and only a changed page is made again", async () => {
		const site = testSite(PAGES);
		expect(await unchanged(site)).toBe(0);
		expect(await unchanged(site)).toBe(4);
		site.write("content/guide/one.md", page("One, but longer.", "One"));
		expect(await unchanged(site)).toBe(3);
		expect(site.out("guide/one/index.html")).toContain("One, but longer.");
	});

	test("are made again when the navigation, a style, the data or a component changes", async () => {
		const site = testSite({ ...PAGES, "content/data/prices.yml": "lamp: 3\n", "components/Price.tsx": 'import { price } from "../lib/price";\nexport default () => <b>{price}</b>;\n', "lib/price.ts": "export const price = 3;\n" });
		const changes: [string, string][] = [
			["content/guide/two.md", page("Two.", "Second")],
			["components/theme.css", ":root { --lamp: 1; }\n"],
			["content/data/prices.yml", "lamp: 4\n"],
			["lib/price.ts", "export const price = 4;\n"],
			["components/Footer.after.tsx", "export default () => <p>{new Date().getFullYear()}</p>;\n"],
			["pancakemd.config.ts", 'export default { title: "Lamps", site: "https://lamp.example" };\n'],
		];
		await site.build();
		for (const [file, text] of changes) {
			site.write(file, text);
			expect([file, await unchanged(site)]).toEqual([file, 0]);
			expect([file, await unchanged(site)]).toEqual([file, 4]);
		}
	}, MANY_BUILDS);

	test("are not trusted when someone else touched them, and other files do not stay", async () => {
		const site = testSite(PAGES);
		await site.build();
		const dist = join(site.root, "dist");
		writeFileSync(join(dist, "guide/one/index.html"), "changed by a script");
		mkdirSync(join(dist, "old/folder"), { recursive: true });
		writeFileSync(join(dist, "old/folder/index.html"), "from another tool");
		site.remove("content/guide/three.md");
		site.write("content/guide/four.md", page("Four.", "Three"));
		await unchanged(site);
		expect(existsSync(join(dist, "old"))).toBe(false);
		expect(existsSync(join(dist, "guide/three"))).toBe(false);
	});

	test("report their problems in every build", async () => {
		const files = { ...PAGES, "content/guide/two.md": page(":::nothing\nText.\n:::\n\n<Header />\n\n:::empty\nText.\n:::", "Two") };
		const site = testSite({ ...files, "content/guide/three.md": page(":::nobody\nText.\n:::", "Three") });
		const first = await site.build();
		expect(first.warnings.join()).toContain("nothing");
		expect(await unchanged(site)).toBe(4);
		site.write("content/guide/three.md", page("Three.", "Three"));
		expect(await unchanged(site)).toBe(3);
		site.write("content/guide/one.md", page(":::nowhere\nText.\n:::", "One"));
		expect(await unchanged(site)).toBe(3);
	});

	test("are made again when a warning is not about their own content", async () => {
		const footer = 'export default (_props, { warn }) => { warn("no light"); return <p>Dark</p>; };\n';
		const site = testSite({ ...PAGES, "components/Footer.tsx": footer });
		const first = await site.build();
		expect(first.warnings.join()).toContain("no light");
		expect(await unchanged(site)).toBe(0);
	});

	test("do not stay after a build that failed", async () => {
		const site = testSite(PAGES);
		await site.build();
		site.write("components/Footer.tsx", 'export default () => { throw new Error("no light"); };\n');
		await expect(site.build()).rejects.toThrow("no light");
		site.remove("components/Footer.tsx");
		expect(await unchanged(site)).toBe(0);
	});

	test("do not stay when a component can show something from outside the site", async () => {
		const outside = [
			"export default () => <p>{Date.now() > 0}</p>;",
			"let count = 0;\nexport default () => <p>{count++ > -1}</p>;",
			"export default () => <p>{process.env.NOTHING}</p>;",
			'export default () => <p>{new Intl.DateTimeFormat("en").format().length > 0}</p>;',
			'import { EOL } from "node:os";\nexport default () => <p>{EOL.length}</p>;',
		];
		for (const code of outside) {
			const site = testSite({ ...PAGES, "components/Footer.after.tsx": code });
			await site.build();
			expect([code, await unchanged(site)]).toEqual([code, 0]);
		}
	}, MANY_BUILDS);
});

describe("the list of the last build", () => {
	test("is not trusted when it is damaged, and never leads out of the output folder", async () => {
		const site = testSite({ ...PAGES, "node_modules/empty.txt": "", "keep.txt": "Mine." });
		await site.build();
		const folder = join(site.root, "node_modules/.cache/pancakemd");
		const list = join(folder, readdirSync(folder).find((name) => name.startsWith("pages-")) ?? "");
		const good = () => readFileSync(list, "utf8");
		const { size, mtimeNs } = statSync(join(site.root, "keep.txt"), { bigint: true });
		const damaged = [
			() => "",
			() => "\0\uffff",
			() => good().slice(0, good().length / 2),
			() => good().replaceAll("\t", " "),
			() => good().replace(/^pancakemd pages \d+/, "pancakemd pages 999"),
			() => `${good()}page\tff\t${size}\t${mtimeNs}\t../keep.txt\t\t\n`,
			() => `${good()}page\tff\t1\t1\tguide/one/index.html\t\t{not json\n`,
		];
		for (const text of damaged) {
			writeFileSync(list, text());
			await unchanged(site);
			expect(await site.read("keep.txt")).toBe("Mine.");
		}
	}, MANY_BUILDS);
});

describe("other files of the last build", () => {
	const WITH_FILES = { ...PAGES, "content/public/price.txt": "3", "content/public/lamp": "a file" };
	const written = (site: TestSite) => (file: string) => statSync(join(site.root, "dist", file)).mtimeMs;

	test("stay when they are the same", async () => {
		const site = testSite(WITH_FILES);
		const kept = ["guide/two.md", "search/p/2.json", "price.txt", "robots.txt"];
		await site.build();
		const before = kept.map(written(site));
		const changed = written(site)("guide/one.md");
		site.write("content/guide/one.md", page("Another text.", "One"));
		await unchanged(site);
		expect(kept.map(written(site))).toEqual(before);
		expect(written(site)("guide/one.md")).not.toBe(changed);
	});

	test("follow their source, also when a file becomes a folder", async () => {
		const site = testSite(WITH_FILES);
		await site.build();
		site.write("content/public/price.txt", "4");
		site.remove("content/public/lamp");
		site.write("content/public/lamp/desk.txt", "in a folder");
		await unchanged(site);
		expect(site.out("price.txt")).toBe("4");
		site.remove("content/public/lamp");
		site.write("content/lamp/index.md", page("A page.", "Lamp"));
		await unchanged(site);
		site.remove("content/lamp");
		site.write("content/public/lamp", "a file again");
		await unchanged(site);
		expect(site.out("lamp")).toBe("a file again");
		site.remove("content/public/lamp");
		await unchanged(site);
		expect(existsSync(join(site.root, "dist/lamp"))).toBe(false);
	});

	test("are right again after someone changed them", async () => {
		const site = testSite(WITH_FILES);
		await site.build();
		writeFileSync(join(site.root, "dist/llms.txt"), "changed by a script");
		writeFileSync(join(site.root, "dist/price.txt"), "5");
		await unchanged(site);
		expect(site.out("price.txt")).toBe("3");
	});

	test("have a whole picture for shared links in every language", async () => {
		const languages = ["en", "nl", "de", "fr", "es", "it", "pt", "da"];
		const pages = Object.fromEntries(languages.slice(1).map((language) => [`content/${language}/index.md`, page("Lamp.")]));
		for (let i = 0; i < 5; i++) {
			const site = testSite({ ...PAGES, ...pages, "pancakemd.config.ts": `export default { title: "Lamp", site: "https://lamp.example", languages: ${JSON.stringify(languages)} };\n` });
			await site.build();
			const pictures = Object.entries(filesIn(join(site.root, "dist"))).filter(([name]) => /social\.\w+\.png$/.test(name));
			expect(pictures).toHaveLength(languages.length);
			expect(new Set(pictures.map(([, hash]) => hash)).size).toBe(1);
		}
	}, MANY_BUILDS);

	test("include one sitemap for all languages", async () => {
		const site = testSite({
			...PAGES,
			"content/nl/index.md": page("Hallo."),
			"pancakemd.config.ts": 'export default { title: "Lamp", site: "https://lamp.example", languages: ["en", "nl"] };\n',
		});
		for (let i = 0; i < 3; i++) {
			await unchanged(site);
			expect(site.out("sitemap.xml").split("<loc>https://lamp.example/nl/</loc>").length).toBe(2);
		}
	});
});
