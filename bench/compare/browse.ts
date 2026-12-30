import { type Browser, type Page } from "@playwright/test";
import { load, serve, slowPage } from "../slow-phone";
import { markOf, routeOf } from "./pages";
import { end, memoryOf } from "./process";
import { type Site, change, fileOf } from "./sites";

export const PORT = 4620;
const PATIENCE = 300_000;
const PAGE = 7;
const NEXT = 8;
/** As a hand does: it arrives at a link before it presses. */
const HOVER = 200;

const shows = (tab: Page, text: string, timeout = PATIENCE) =>
	tab.waitForFunction((wanted) => document.body?.innerText.includes(wanted), text, { timeout });

export interface Written {
	/** From the command until the browser shows the page. */
	start: number;
	/** From saving the page until the browser shows it. */
	saves: number[];
	memoryAtStart: number;
	memoryAtEnd: number;
}

/** Starts dev mode, opens a page and saves it a number of times, or until `limit` milliseconds are over. */
export async function write(site: Site, browser: Browser, name: string, saves: number, limit = Number.POSITIVE_INFINITY): Promise<Written> {
	if (await fetch(`http://localhost:${PORT}/`).then(() => true, () => false)) {
		throw new Error(`something else answers on port ${PORT}`);
	}
	const context = await browser.newContext();
	const tab = await context.newPage();
	const wanted = site.wanted.get(routeOf(PAGE))?.[0] ?? "";
	const started = performance.now();
	const proc = Bun.spawn(site.tool.dev, { cwd: site.root, env: site.env, stdout: "ignore", stderr: "ignore", detached: true });
	try {
		while (true) {
			const response = await tab.goto(`http://localhost:${PORT}/${routeOf(PAGE)}`, { waitUntil: "commit" }).catch(() => undefined);
			if (response?.ok()) {
				break;
			}
			if (proc.exitCode !== null || performance.now() - started > PATIENCE) {
				throw new Error("dev mode did not start");
			}
			await Bun.sleep(10);
		}
		await shows(tab, wanted);
		const start = performance.now() - started;
		await Bun.sleep(1000);
		const memoryAtStart = memoryOf(proc.pid);
		const times: number[] = [];
		const begun = performance.now();
		for (let i = 0; i < saves && performance.now() - begun < limit; i++) {
			const mark = `${name}-${i}`;
			const saved = performance.now();
			change(site, PAGE, mark);
			await shows(tab, markOf(PAGE, mark));
			times.push(performance.now() - saved);
			await Bun.sleep(500);
		}
		return { start, saves: times, memoryAtStart, memoryAtEnd: memoryOf(proc.pid) };
	} finally {
		end(proc.pid);
		await proc.exited;
		await context.close();
	}
}

export interface Read {
	paint: number;
	largest: number;
	blocked: number;
	kilobytes: number;
	requests: number;
	/** From pressing a link in the sidebar or below the page until the text of the next page is there. */
	next?: number;
	/** From pressing search until the first result, with the words typed at once. */
	search?: number;
}

/** Reads a built site as somebody with a slow phone and a slow connection. */
export async function read(site: Site, browser: Browser): Promise<Read> {
	const server = await serve(`${site.root}/${site.tool.out}`);
	try {
		const file = fileOf(site, routeOf(PAGE));
		const url = `${server.url}/${routeOf(PAGE)}${file.endsWith("index.html") ? "/" : ""}`;
		const { paint, largest, blocked, kilobytes, requests } = await load(browser, url);
		return { paint, largest, blocked, kilobytes, requests, next: await next(browser, url), search: await search(browser, url, site) };
	} finally {
		server.close();
	}
}

/** With a wide window, because on a phone the links are in a menu that differs per tool. */
async function wide(browser: Browser, url: string, prepare?: (tab: Page) => Promise<unknown>): Promise<Page> {
	const tab = await slowPage(browser, { viewport: { width: 1440, height: 900 } });
	await prepare?.(tab);
	await tab.goto(url, { waitUntil: "networkidle" });
	return tab;
}

/**
 * Runs inside every page, so that asking for the text from outside adds nothing. Keeps when a link was pressed, also over
 * to another page, and looks in every frame if the text is there. The frame after that shows it.
 */
function timeNext(text: string): void {
	const now = () => performance.timeOrigin + performance.now();
	addEventListener("click", () => sessionStorage.setItem("pressed", `${now()}`), true);
	const look = () => {
		const pressed = sessionStorage.getItem("pressed");
		if (pressed && document.body?.textContent?.includes(text)) {
			requestAnimationFrame(() => Object.assign(window, { arrived: now() - Number(pressed) }));
			return;
		}
		requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

async function next(browser: Browser, url: string): Promise<number | undefined> {
	const tab = await wide(browser, url, (page) => page.addInitScript(timeNext, markOf(NEXT)));
	const link = tab.locator(`a[href*="page-000${NEXT}"]:visible`).first();
	try {
		if ((await link.count()) === 0) {
			return undefined;
		}
		await link.hover();
		await Bun.sleep(HOVER);
		await link.click({ noWaitAfter: true });
		const arrived = () => (window as unknown as { arrived?: number }).arrived;
		return await (await tab.waitForFunction(arrived, undefined, { timeout: 60_000, polling: 100 })).jsonValue();
	} finally {
		await tab.context().close();
	}
}

/** Some tools have their search in a shadow tree. */
function isTyping(): boolean {
	let active = document.activeElement;
	while (active?.shadowRoot?.activeElement) {
		active = active.shadowRoot.activeElement;
	}
	return active instanceof HTMLInputElement;
}

async function search(browser: Browser, url: string, { tool }: Site): Promise<number | undefined> {
	if (!tool.search) {
		return undefined;
	}
	const { open, result } = tool.search;
	const tab = await wide(browser, url);
	try {
		const button = tab.locator(open).locator("visible=true").first();
		await button.hover();
		await Bun.sleep(HOVER);
		const pressed = performance.now();
		await button.click();
		await tab.waitForFunction(isTyping, undefined, { timeout: 60_000 });
		// Stands in the last part of every page: VitePress does not find what is above the first heading.
		await tab.keyboard.type("server");
		await tab.locator(result).locator("visible=true").first().waitFor({ timeout: 60_000 });
		return performance.now() - pressed;
	} finally {
		await tab.context().close();
	}
}
