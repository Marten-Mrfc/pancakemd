import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

/** Orca needs a while to speak, and what comes later is printed with the next key. */
const WAIT_MS = 3000;

const [folder = "", route = "/", selector = "", ...keys] = process.argv.slice(2);
const log = process.env.ORCA_LOG ?? "";
const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));

const server = Bun.serve({
	port: 0,
	async fetch(request) {
		const { pathname } = new URL(request.url);
		const file = Bun.file(join(resolve(folder), pathname.endsWith("/") ? `${pathname}index.html` : pathname));
		return (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
	},
});
const browser = await chromium.launch({ headless: false, env, args: ["--force-renderer-accessibility", "--window-size=1280,900"] });
const page = await browser.newPage({ viewport: { width: Number(process.env.WIDTH ?? 1280), height: 720 } });

let printed = 0;
async function listen(action: string) {
	await page.waitForTimeout(WAIT_MS);
	const said = [...readFileSync(log, "utf8").matchAll(/SPEECH OUTPUT: '(.*?)'(?: \{.*)?$/gm)].map((match) => match[1]?.trim());
	console.log(`${action.padEnd(12)} ${said.slice(printed).join(" | ")}`);
	printed = said.length;
}

await page.goto(new URL(route, server.url).href);
await listen("open");
Bun.spawnSync(["xdotool", "mousemove", "6", "600", "click", "1"]);
await page.locator(selector).first().focus();
await listen("focus");
for (const key of keys) {
	Bun.spawnSync(["xdotool", "key", key]);
	await listen(key);
}
await browser.close();
await server.stop(true);
