import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "pancakemd/api";
import { preview } from "../packages/pancakemd/src/preview";
import { DOCS, docsRoutes, KITCHEN_SINK, kitchenSinkRoutes, SCHEMES, WIDTHS } from "./support/kitchen-sink";

const HELP = "usage: bun run shots [--docs] [part of a route ...]    pictures go to tests/.shots";
const PARALLEL = 4;
const args = process.argv.slice(2);
const filters = args.filter((arg) => !arg.startsWith("--"));
const site = args.includes("--docs") ? DOCS : KITCHEN_SINK;
if (args.includes("--help")) {
	console.log(HELP);
	process.exit(0);
}
const all = site === DOCS ? docsRoutes() : kitchenSinkRoutes();
const routes = all.filter((route) => filters.length === 0 || filters.some((part) => route.includes(part)));
if (routes.length === 0) {
	console.error(`no page matches ${filters.join(", ")}\n${HELP}`);
	process.exit(1);
}

const out = join(import.meta.dir, ".shots");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build(site, { quiet: true });
const server = await preview(site, { quiet: true });
const browser = await chromium.launch();
const jobs = routes.flatMap((route) => WIDTHS.flatMap((width) => SCHEMES.map((scheme) => ({ route, width, scheme }))));
const total = jobs.length;

async function work(): Promise<void> {
	for (let job = jobs.shift(); job; job = jobs.shift()) {
		const { route, width, scheme } = job;
		const page = await browser.newPage({
			viewport: { width, height: 800 },
			colorScheme: scheme,
			reducedMotion: "reduce",
			deviceScaleFactor: width === 320 ? 2 : 1,
		});
		await page.goto(new URL(route.slice(1), server.url).href, { waitUntil: "networkidle" });
		await page.evaluate(async () => {
			const images = [...document.images];
			for (const image of images) {
				image.loading = "eager";
			}
			await Promise.all(images.map((image) => image.decode().catch(() => {})));
		});
		const name = route.replace(/^\/|\/$/g, "").replaceAll("/", "-") || "home";
		await page.screenshot({ path: join(out, `${name}-${width}-${scheme}.png`), fullPage: !route.includes("long-page") });
		await page.close();
	}
}

await Promise.all(Array.from({ length: PARALLEL }, work));
await browser.close();
await server.stop();
console.log(`${total} pictures in ${out}`);
process.exit(0);
