#!/usr/bin/env bun
/**
 * Takes the pictures of the README and the one for shared links again, from the home page of the documentation.
 * Needed when that page or the logo changes.
 * First build the docs: `cd docs && bun ../packages/pancakemd/src/cli.ts build && cd .. && bun tests/readme-pictures.ts`
 */
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const ROOT = join(import.meta.dir, "..");
const BUILD = join(ROOT, "docs/dist");
const IMAGES = join(ROOT, ".github/images");
const sharp = createRequire(join(ROOT, "packages/pancakemd/package.json"))("sharp");

interface Picture {
	name: string;
	/** What is in the picture. */
	part: string;
	/** The page it is on, when that is not the home page. */
	from?: string;
	height?: number;
	/** Where it goes, when that is not the README. It is then one PNG at the size that is given here. */
	file?: string;
	width?: number;
	/** Styles for the picture only: they take away what a reader of the README can't use. */
	css: string;
}

const ALONE = "html { scrollbar-width: none; scrollbar-gutter: auto !important; } .pc-header, .pc-skip { display: none !important; }";
/** The title, one line that says what it is, and the top of the example with the pancake on it. */
const POSTER = `
	.home { overflow: hidden; }
	.start, .terms, .proof > figcaption, .sections { display: none !important; }
	.hero { padding-block-start: 2.25rem !important; }
	.promise { font-size: 0 !important; }
	.promise::after { content: "Documentation sites from a folder of Markdown."; font-size: 1.75rem; line-height: 1.35; }
	.proof { margin-block-start: 0.5rem !important; }
`;
/** The Markdown of the README itself, on a site of its own. */
const README_PAGE = "readme/";
const PICTURES: Picture[] = [
	{
		name: "social",
		file: "docs/content/public/social.png",
		part: ".home",
		width: 1200,
		height: 630,
		css: `${POSTER} .sheet { --start: 21.25rem !important; } .promise::after { content: "PancakeMD makes documentation sites from Markdown."; }`,
	},
	{ name: "banner", part: ".home", height: 600, css: POSTER },
	{
		name: "page",
		part: ".sheet",
		height: 500,
		css: ".sheet { border-radius: 0 !important; box-shadow: none !important; }",
	},
	{
		name: "signs",
		part: ".pc-content",
		from: README_PAGE,
		css: `
			html, body { background: none !important; }
			.pc-content * { box-shadow: none !important; }
			.pc-content details { display: none !important; }
			.pc-content { display: grid !important; grid-template-columns: 1fr 1fr; gap: 1rem 1.5rem; align-items: start; inline-size: 54rem; max-inline-size: none !important; padding: 0 !important; }
			.pc-content > * { margin: 0 !important; }
			.pc-content > .pc-chart { grid-area: 1 / 2 / span 3; }
		`,
	},
];

const signs = /^## Just Markdown.*?^```md\n(.*?)^```/ms.exec(await Bun.file(join(ROOT, "README.md")).text())?.[1];
if (!signs) {
	throw new Error("README.md has no Markdown under \"Just Markdown\"");
}
const readmeSite = await mkdtemp(join(tmpdir(), "readme-"));
await Bun.write(join(readmeSite, "content/index.md"), `# Signs\n\n${signs}`);
await Bun.$`bun ${join(ROOT, "packages/pancakemd/src/cli.ts")} build --base /${README_PAGE}`.cwd(readmeSite).quiet();

const server = Bun.serve({
	port: 0,
	fetch: ({ url }) => {
		const path = decodeURIComponent(new URL(url).pathname);
		const isReadme = path.startsWith(`/${README_PAGE}`);
		const file = isReadme ? path.slice(README_PAGE.length) : path;
		return new Response(Bun.file(join(isReadme ? join(readmeSite, "dist") : BUILD, file.endsWith("/") ? `${file}index.html` : file)));
	},
});
const browser = await chromium.launch();
const takes = PICTURES.flatMap((picture) =>
	(picture.file ? (["light"] as const) : (["light", "dark"] as const)).map((colorScheme) => ({ ...picture, colorScheme })),
);
await Promise.all(
	takes.map(async ({ name, part, file, from = "", width = 1280, height, css, colorScheme }) => {
		const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: file ? 1 : 2, colorScheme, reducedMotion: "reduce" });
		await page.goto(server.url.href + from);
		await page.addStyleTag({ content: ALONE + css });
		await page.evaluate(() => document.fonts.ready);
		const element = page.locator(part);
		await element.scrollIntoViewIfNeeded();
		const box = await element.boundingBox();
		if (!box) {
			throw new Error(`${part} is not on the page`);
		}
		const top = box.y + (await page.evaluate(() => scrollY));
		const clip = { x: box.x, y: top, width: box.width, height: height ?? box.height };
		const png = await page.screenshot({ clip, fullPage: true, animations: "disabled", omitBackground: true });
		if (file) {
			await sharp(png).png({ palette: true, colours: 128 }).toFile(join(ROOT, file));
			return page.close();
		}
		await sharp(png).webp({ quality: 88 }).toFile(join(IMAGES, `${name}-${colorScheme}.webp`));
		await page.close();
	}),
);
await browser.close();
await server.stop();
await rm(readmeSite, { recursive: true });
