import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { join } from "node:path";
import { page, testSite } from "../support/site";

const require = createRequire(join(import.meta.dir, "../../packages/pancakemd/package.json"));

type Sharp = typeof import("../../packages/pancakemd/node_modules/sharp").default;

const sharp = require("sharp") as Sharp;
const plain = (background: string, width = 1200) => sharp({ create: { width, height: 600, channels: 3, background } });

async function picture(file: string, background: string): Promise<void> {
	await plain(background).png().toFile(file);
}

const variants = (html: string) => [...(/srcset="([^"]+)"/.exec(html)?.[1] ?? "").matchAll(/(\S+) (\d+)w/g)].map(([, url = "", width]) => ({ url, width }));

describe("images", () => {
	test("smaller versions have a new address when the picture changes, and may be kept forever", async () => {
		const project = testSite({ "content/index.md": page("![A lamp](./lamp.png)") });
		const file = join(project.root, "content/lamp.png");
		await picture(file, "red");
		await project.build();
		const first = variants(project.out("index.html"));
		expect(first.map(({ width }) => width)).toEqual(["480", "768", "1080", "1200"]);
		for (const { url } of first) {
			expect(url).toMatch(/^\/_pancakemd\/img\/lamp-png-\d+\.[0-9a-f]{12}\.webp$/);
			expect(project.out(url).length).toBeGreaterThan(0);
		}
		expect(project.out("_headers")).toContain("/_pancakemd/img/*\n  Cache-Control: public, max-age=31536000, immutable");

		await project.build();
		expect(variants(project.out("index.html"))).toEqual(first);

		await picture(file, "blue");
		await project.build();
		const second = variants(project.out("index.html"));
		expect(second).toHaveLength(first.length);
		expect(second.some(({ url }) => first.some((old) => old.url === url))).toBe(false);
	});

	test("a photo stands upright, as the camera was held", async () => {
		const project = testSite({ "content/index.md": page("![A lamp](./lamp.jpg)") });
		const top = await plain("blue", 100).png().toBuffer();
		// Its left side is up once it is turned.
		const photo = plain("red").composite([{ input: top, left: 0, top: 0 }]).jpeg().withMetadata({ orientation: 6 });
		await photo.toFile(join(project.root, "content/lamp.jpg"));
		await project.build();
		const html = project.out("index.html");
		expect(html).toContain('width="600" height="1200"');
		const [small] = variants(html);
		expect(small?.width).toBe("480");
		const { data, info } = await sharp(join(project.root, "dist", small?.url ?? "")).raw().toBuffer({ resolveWithObject: true });
		expect([info.width, info.height]).toEqual([480, 960]);
		const [red = 0, , blue = 0] = data;
		expect(blue).toBeGreaterThan(red + 100);
		expect(data.at(-3)).toBeGreaterThan((data.at(-1) ?? 0) + 100);
	});

	test("WebP files, the colours of print and those of a Mac get smaller versions too", async () => {
		const project = testSite({ "content/index.md": page("![A](./a.webp)\n\n![B](./b.jpg)\n\n![C](./c.png)") });
		await plain("red").webp().toFile(join(project.root, "content/a.webp"));
		await plain("red").toColourspace("cmyk").jpeg().toFile(join(project.root, "content/b.jpg"));
		await plain("#e11111").withIccProfile("p3").png().toFile(join(project.root, "content/c.png"));
		expect((await project.build()).warnings).toEqual([]);
		const urls = [...project.out("index.html").matchAll(/(\/_pancakemd\/img\/\S+) 480w/g)].map(([, url = ""]) => url);
		expect(urls).toHaveLength(3);
		for (const url of urls) {
			const { width, height, format } = await sharp(join(project.root, "dist", url)).metadata();
			expect([width, height, format]).toEqual([480, 240, "webp"]);
		}
		// Without a conversion, the numbers for the wide colours of a Mac would make a duller red.
		const [red = 0, green = 0] = await sharp(join(project.root, "dist", urls[2] ?? "")).raw().toBuffer();
		expect(Math.abs(red - 0xe1)).toBeLessThan(8);
		expect(Math.abs(green - 0x11)).toBeLessThan(8);
	});
});
