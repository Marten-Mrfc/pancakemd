import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { testSite } from "../support/site";

const config = (extra: string) => `export default { title: "Lamps", site: "https://docs.example.com", ${extra} };\n`;
const PAGES = { "content/index.md": "# Home\n", "content/a/one.md": "---\ntitle: One\ndescription: First\n---\n", "content/a/two.md": "# Two\n" };
const picture = (html: string) => /og:image" content="https:\/\/docs\.example\.com\/([^"]+)/.exec(html)?.[1];

describe("pictures for shared links", () => {
	test("one for the site by default", async () => {
		const project = testSite({ "pancakemd.config.ts": config(""), ...PAGES });
		await project.build();
		const path = picture(project.out("index.html")) ?? "";
		expect(picture(project.out("a/one/index.html"))).toBe(path);
		const bytes = await Bun.file(join(project.root, "dist", path)).bytes();
		expect(new DataView(bytes.buffer).getUint32(16)).toBe(1200);
	});

	test("one for each page, except where a page has its own", async () => {
		const project = testSite({
			"pancakemd.config.ts": config("socialImages: true"),
			...PAGES,
			"content/a/own.md": "---\ntitle: Own\nimage: ./own.png\n---\n",
			"content/a/own.png": "x",
		});
		await project.build();
		const names = ["index.html", "a/one/index.html", "a/two/index.html"].map((file) => picture(project.out(file)));
		expect(new Set(names).size).toBe(3);
		expect(picture(project.out("a/own/index.html"))).toBe("a/own.png");
		expect(readdirSync(join(project.root, "dist/_pancakemd/assets")).filter((name) => name.startsWith("social."))).toHaveLength(3);
	});

	test("a card with letters that our font lacks is drawn with a font of the system", async () => {
		const project = testSite({ "pancakemd.config.ts": config("socialImages: true"), "content/index.md": "# Home\n", "content/japanese.md": "# ランプ\n" });
		const report = await project.build();
		expect(report.warnings).toEqual([]);
		for (const file of ["index.html", "japanese/index.html"]) {
			const bytes = await Bun.file(join(project.root, "dist", picture(project.out(file)) ?? "")).bytes();
			expect(new DataView(bytes.buffer).getUint32(16)).toBe(1200);
		}
	});

	test("the drawing is a component, and dev shows the picture", async () => {
		const project = testSite({
			"pancakemd.config.ts": config("socialImages: true"),
			...PAGES,
			"components/SocialCard.tsx":
				'export default ({ title }: { title: string }) => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><desc>{title}</desc></svg>;\n',
		});
		const { url } = await project.dev();
		const html = await (await fetch(`${url}a/one/`)).text();
		const response = await fetch(url + picture(html));
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(new DataView(await response.arrayBuffer()).getUint32(16)).toBe(20);
	});

	test("none without an address, with false, or with a picture of the user", async () => {
		for (const files of [{ "pancakemd.config.ts": "export default {};" }, { "pancakemd.config.ts": config("socialImages: false") }]) {
			const project = testSite({ ...PAGES, ...files });
			await project.build();
			expect(project.out("index.html")).not.toContain("og:image");
		}
		const project = testSite({ "pancakemd.config.ts": config(""), ...PAGES, "content/public/social.png": "x" });
		await project.build();
		expect(picture(project.out("index.html"))).toBe("social.png");
	});
});
