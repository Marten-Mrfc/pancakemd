#!/usr/bin/env bun
/**
 * Takes the pictures of the example sites again: those on the home page, on the overview of the examples, and of features
 * such as search and the error screen.
 * Needed when the frame of a page or one of the pages below changes. First build the docs, then the examples:
 * `cd docs && bun ../packages/pancakemd/src/cli.ts build && cd .. && bun scripts/examples.ts && bun tests/pictures.ts`
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Page, chromium } from "@playwright/test";
import { tutorialFiles } from "./support/tutorial";

const ROOT = join(import.meta.dir, "..");
const BUILD = join(ROOT, "docs/dist");
const IMAGES = join(ROOT, "docs/content/images");
const PACKAGE = join(ROOT, "packages/pancakemd");
const CLI = [process.execPath, join(PACKAGE, "src/cli.ts")];
const sharp = createRequire(join(PACKAGE, "package.json"))("sharp");
const work = mkdtempSync(join(tmpdir(), "pictures-"));

interface Picture {
	name: string;
	page: string;
	/** Where the page is, when that is not in the examples. */
	from?: string;
	/** What a reader does before the picture. */
	act?: (page: Page) => Promise<void>;
	size: [width: number, height: number];
	/** Pixels for each pixel of the page. The large ones on the home page need two. */
	scale: number;
}

/** A copy of the example of a library, with PancakeMD in it. */
function copyOfLibrary(name: string): string {
	const root = join(work, name);
	cpSync(join(PACKAGE, "examples/library"), root, { recursive: true });
	mkdirSync(join(root, "node_modules"));
	symlinkSync(PACKAGE, join(root, "node_modules/pancakemd"), "junction");
	return root;
}

/** The library with an older version, from a tag as in a real repository. */
function buildVersions(): string {
	const root = copyOfLibrary("versions");
	const git = (...args: string[]) => {
		const { exitCode, stderr } = Bun.spawnSync(["git", "-c", "user.name=Example", "-c", "user.email=example@example.com", ...args], { cwd: root });
		if (exitCode !== 0) {
			throw new Error(stderr.toString());
		}
	};
	writeFileSync(join(root, ".gitignore"), "node_modules\ndist\n");
	git("init", "--quiet");
	git("add", ".");
	git("commit", "--quiet", "--message", "Kettle 1.6");
	git("tag", "v1.6.0");
	const config = join(root, "pancakemd.config.ts");
	writeFileSync(config, readFileSync(config, "utf8").replace(/\tannouncement:.*\n/, '\tversions: [{ label: "2.0" }, { label: "1.6", ref: "v1.6.0" }],\n'));
	const { exitCode, stdout, stderr } = Bun.spawnSync([...CLI, "build", root, "--base", "/versions/"]);
	if (exitCode !== 0) {
		throw new Error(`${stdout}${stderr}`);
	}
	return join(root, "dist");
}

/** The library in the other look, without its own colour. */
function buildPrintLook(): string {
	const root = copyOfLibrary("print-look");
	rmSync(join(root, "components/theme.css"));
	const config = join(root, "pancakemd.config.ts");
	writeFileSync(config, readFileSync(config, "utf8").replace("defineConfig({\n", 'defineConfig({\n\tlook: "print",\n'));
	const { exitCode, stdout, stderr } = Bun.spawnSync([...CLI, "build", root, "--base", "/print-look/"]);
	if (exitCode !== 0) {
		throw new Error(`${stdout}${stderr}`);
	}
	return join(root, "dist");
}

/** The site that the tutorial makes. */
function buildTutorial(): string {
	const root = join(work, "lantern-docs");
	const files = { "package.json": '{ "name": "lantern-docs" }', ...tutorialFiles() };
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	mkdirSync(join(root, "node_modules"));
	symlinkSync(PACKAGE, join(root, "node_modules/pancakemd"), "junction");
	const { exitCode, stdout, stderr } = Bun.spawnSync([...CLI, "build", root, "--base", "/tutorial/"]);
	if (exitCode !== 0) {
		throw new Error(`${stdout}${stderr}`);
	}
	return join(root, "dist");
}

/** A site in `pancakemd dev` with a mistake in a component. */
async function startBroken(): Promise<{ url: string; stop: () => void }> {
	const root = copyOfLibrary("broken");
	writeFileSync(join(root, "components/Price.tsx"), `import type { ComponentProps } from "pancakemd";

const PLANS = { free: 0, team: 12 };

export default function Price({ plan }: ComponentProps) {
	const euros = PLANS[plan].toFixed(2);
	return <strong>€ {euros}</strong>;
}
`);
	writeFileSync(join(root, "content/guide/testing.md"), "---\ntitle: Testing\n---\n\nA team pays <Price plan=\"taem\" /> a month.\n");
	const port = 4700 + Math.floor(Math.random() * 200);
	const dev = Bun.spawn([...CLI, "dev", root, "--port", String(port)], { stdout: "ignore", stderr: "ignore" });
	const url = `http://localhost:${port}/`;
	for (let i = 0; i < 100 && !(await fetch(url).then(() => true, () => false)); i++) {
		await Bun.sleep(50);
	}
	return { url, stop: () => dev.kill() };
}

/** Sites of their own, by the start of their address. */
const SITES: Record<string, string> = { "/versions/": buildVersions(), "/tutorial/": buildTutorial(), "/print-look/": buildPrintLook() };
const broken = await startBroken();

const PICTURES: Picture[] = [
	{ name: "home-api", page: "api/api/shipments/create-shipment/", size: [1360, 820], scale: 2 },
	{ name: "home-help", page: "helpcenter/bookings/no-shows/", size: [1040, 760], scale: 2 },
	{ name: "home-handbook", page: "handbook/working/time-off/", size: [1040, 760], scale: 2 },
	{ name: "example-library", page: "library/", size: [1200, 750], scale: 1 },
	{ name: "example-api", page: "api/api/shipments/create-shipment/", size: [1200, 750], scale: 1 },
	{ name: "example-helpcenter", page: "helpcenter/", size: [1200, 750], scale: 1 },
	{ name: "example-handbook", page: "handbook/first-week/", size: [1200, 750], scale: 1 },
	{
		name: "feature-search",
		page: "library/guide/install/",
		size: [1200, 640],
		scale: 1.5,
		act: async (page) => {
			await page.keyboard.press("Control+k");
			await page.keyboard.type("shedule");
			await page.getByRole("option").first().waitFor();
			await page.waitForTimeout(400);
		},
	},
	{
		name: "feature-request",
		page: "api/api/shipments/create-shipment/",
		size: [1200, 720],
		scale: 1.5,
		act: async (page) => {
			await page.getByRole("button", { name: "Test request" }).click();
			await page.getByRole("dialog").waitFor();
		},
	},
	{
		name: "feature-languages",
		page: "helpcenter/nl/bookings/move/",
		size: [1200, 600],
		scale: 1.5,
		act: (page) => page.locator(".pc-switch-open:visible").first().click({ timeout: 5000 }),
	},
	{
		name: "feature-menu",
		page: "library/guide/retries/",
		size: [1200, 600],
		scale: 1.5,
		act: (page) => page.locator(".pc-actions-more").click(),
	},
	{ name: "feature-blog", page: "library/blog/", size: [1200, 720], scale: 1.5 },
	{
		name: "feature-versions",
		from: "versions/",
		page: "1.6/guide/scheduling/",
		size: [1200, 600],
		scale: 1.5,
		act: (page) => page.locator(".pc-switch-open:visible").first().click({ timeout: 5000 }),
	},
	{ name: "tutorial-home", from: "tutorial/", page: "", size: [1200, 620], scale: 1 },
	{ name: "look-print", from: "print-look/", page: "guide/retries/", size: [1440, 800], scale: 1.25 },
	{ name: "parts", page: "library/guide/retries/", size: [1440, 800], scale: 1.25 },
	{ name: "feature-error", from: broken.url, page: "guide/testing/", size: [1200, 640], scale: 1.5, act: async (page) => void (await page.getByRole("dialog").waitFor()) },
];

const server = Bun.serve({
	port: 0,
	fetch: ({ url }) => {
		const path = decodeURIComponent(new URL(url).pathname);
		const [base = "/", root = BUILD] = Object.entries(SITES).find(([start]) => path.startsWith(start)) ?? [];
		const file = path.slice(base.length);
		return new Response(Bun.file(join(root, file.endsWith("/") || !file ? `${file}index.html` : file)));
	},
});
const browser = await chromium.launch();
/** Names on the command line take only those pictures. */
const wanted = process.argv.slice(2);
for (const { name, from = "demo/", page: path, size, scale, act } of PICTURES) {
	if (wanted.length > 0 && !wanted.some((text) => name.includes(text))) {
		continue;
	}
	for (const colorScheme of ["light", "dark"] as const) {
		const [width, height] = size;
		const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme });
		await page.goto(new URL(from + path, server.url).href);
		await page.evaluate(() => document.fonts.ready);
		await act?.(page);
		const png = await page.screenshot({ animations: "disabled" });
		await sharp(png).png({ palette: true, colours: 256, dither: 0 }).toFile(join(IMAGES, `${name}${colorScheme === "dark" ? "-dark" : ""}.png`));
		await page.close();
	}
}
await browser.close();
await server.stop();
broken.stop();
rmSync(work, { recursive: true, force: true });
