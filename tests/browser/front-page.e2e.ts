import type { Page } from "@playwright/test";
import { DOCS_URL } from "../support/kitchen-sink";
import { expect, test } from "../support/test";

/** How far down the example page the line is, from 0 to 1. */
const lineAt = (page: Page) =>
	page.locator(".sheet").evaluate((sheet) => {
		const around = sheet.getBoundingClientRect();
		const line = sheet.querySelector(".sheet-line")?.getBoundingClientRect() ?? new DOMRect();
		return (line.top + line.height / 2 - around.top) / around.height;
	});

test("the line turns the Markdown into the page with the scrolling, and back", async ({ page }) => {
	await page.goto(DOCS_URL);
	const start = await lineAt(page);
	expect(start).toBeGreaterThan(0.2);
	expect(start).toBeLessThan(0.6);
	await page.evaluate(() => scrollTo(0, innerHeight * 0.4));
	await expect.poll(() => lineAt(page)).toBeGreaterThan(start + 0.1);
	await page.evaluate(() => scrollTo(0, innerHeight));
	await expect.poll(() => lineAt(page)).toBeGreaterThan(1);
	await page.evaluate(() => scrollTo(0, 0));
	await expect.poll(() => lineAt(page)).toBeCloseTo(start, 2);
});

test("the line can be dragged, and moved with the keyboard", async ({ page }) => {
	await page.goto(DOCS_URL);
	const line = await page.locator(".sheet-line").boundingBox();
	const sheet = await page.locator(".sheet").boundingBox();
	if (!line || !sheet) {
		throw new Error("no line");
	}
	await page.mouse.move(line.x + 200, line.y + line.height / 2);
	await page.mouse.down();
	await page.mouse.move(line.x + 200, sheet.y + sheet.height * 0.2);
	await page.mouse.up();
	expect(await lineAt(page)).toBeCloseTo(0.2, 1);
	await page.getByRole("slider", { name: "How much of the page is finished" }).press("End");
	expect(await lineAt(page)).toBeCloseTo(1, 1);
});

test("who asks for less motion gets a line that stands still", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(DOCS_URL);
	const start = await lineAt(page);
	await page.evaluate(() => scrollTo(0, innerHeight * 0.4));
	expect(await lineAt(page)).toBeCloseTo(start, 2);
});

test("the chart follows the table that is typed", async ({ page }) => {
	await page.goto(DOCS_URL);
	const field = page.getByRole("textbox", { name: "Markdown of the chart" });
	const names = page.locator(".live .pc-chart-name");
	const text = await field.inputValue();
	await expect(names).toHaveCount(5);
	await field.fill(text.replace("Pancakes eaten", "Eggs").replace("| Monday    | 3 ", "| Sunday    | 28 "));
	await expect(page.locator(".live figcaption")).toHaveText("Eggs");
	await expect(names.first()).toHaveText("Sunday");
	const size = (i: number) => page.locator(".live .pc-chart-group").nth(i).evaluate((group) => (group.firstElementChild as HTMLElement).style.getPropertyValue("--size"));
	expect(await size(0)).toBe("1");
	expect(await size(4)).toBe("0.5");
	await field.fill(text.replace(/\| Friday.*\n/, ""));
	await expect(names).toHaveCount(4);
	await field.fill("");
	await expect(names).toHaveCount(0);
	await field.fill(text);
	await expect(names).toHaveCount(5);
});

test("a card stands at its link, also where the page is drawn larger", async ({ page }) => {
	await page.setViewportSize({ width: 3440, height: 1300 });
	await page.goto(DOCS_URL);
	const link = page.getByRole("link", { name: "What it understands" });
	await link.scrollIntoViewIfNeeded();
	await link.hover();
	const card = page.locator(".pc-peek:popover-open");
	await expect(card).toBeVisible();
	await expect.poll(() => card.evaluate((element) => element.getAnimations().length)).toBe(0);
	const [at, of] = await Promise.all([card.boundingBox(), link.boundingBox()]);
	if (!at || !of) {
		throw new Error("no card");
	}
	expect(Math.min(Math.abs(at.y - of.y - of.height), Math.abs(of.y - at.y - at.height))).toBeLessThan(24);
	expect(at.x).toBeLessThan(of.x + of.width);
	expect(at.x + at.width).toBeGreaterThan(of.x);
});

test("nothing on the page moves by itself for long, or at all for who asks for less motion", async ({ page }) => {
	const moving = () => page.locator(".home").evaluate((home) => home.getAnimations({ subtree: true }).filter(({ playState, timeline }) => playState === "running" && timeline === document.timeline).length);
	await page.goto(DOCS_URL);
	await expect.poll(moving, { timeout: 8000 }).toBe(0);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.reload();
	expect(await moving()).toBe(0);
});

test("the bars run in real time when asked, and stop when asked", async ({ page }) => {
	await page.goto(DOCS_URL);
	const last = page.locator(".race li").last();
	const share = () => last.locator(".race-bar").evaluate((bar) => bar.getBoundingClientRect().width / (bar as HTMLElement).offsetWidth);
	expect(await share()).toBeGreaterThan(0.9);
	await page.getByRole("button", { name: "Run it in real time" }).click();
	expect(await share()).toBeLessThan(0.2);
	await page.getByRole("button", { name: "Stop" }).click();
	expect(await share()).toBeGreaterThan(0.9);
});

test("a colour is set for the whole page, with the line of CSS that does it", async ({ page }) => {
	await page.goto(DOCS_URL);
	const link = page.getByRole("link", { name: "See all components" });
	const before = await link.evaluate((element) => getComputedStyle(element).color);
	await page.getByRole("radio", { name: "Brick" }).check();
	expect(await link.evaluate((element) => getComputedStyle(element).color)).not.toBe(before);
	expect(await page.locator(".paint b").evaluate((value) => getComputedStyle(value, "::before").content)).toBe('"#c2341d"');
});

const SCREENS = [
	{ width: 3440, height: 1300 },
	{ width: 2560, height: 1300 },
	{ width: 1728, height: 990 },
	{ width: 1366, height: 650 },
	{ width: 1204, height: 640 },
	{ width: 1024, height: 768 },
	{ width: 820, height: 1180 },
	{ width: 844, height: 390 },
	{ width: 390, height: 844 },
	{ width: 360, height: 640 },
	{ width: 320, height: 568 },
	{ width: 280, height: 653 },
];

for (const viewport of SCREENS) {
	test(`fits a screen of ${viewport.width} by ${viewport.height}`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.goto(DOCS_URL);
		await expect(page.locator("[data-folded]")).toHaveCount(0);
		await expect.poll(() => page.evaluate(faults)).toEqual([]);
	});
}

for (const viewport of [{ width: 1204, height: 640 }, { width: 844, height: 390 }, { width: 430, height: 932 }, { width: 390, height: 844 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
	test(`fits a screen of ${viewport.width} by ${viewport.height} with a wide system font`, async ({ page }) => {
		await page.setViewportSize(viewport);
		await page.goto(DOCS_URL);
		await page.addStyleTag({ content: ".home { letter-spacing: 0.07em; }" });
		await expect(page.locator("[data-folded]")).toHaveCount(0);
		await expect.poll(() => page.evaluate(faults)).toEqual([]);
	});
}

test("without JavaScript every part is there, and no button that does nothing", async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto(DOCS_URL);
	await expect(page.locator(".race-start")).toBeHidden();
	expect(await page.locator(".part").last().evaluate((part) => getComputedStyle(part).contentVisibility)).toBe("visible");
	await context.close();
});

/** What is wrong with the page on this screen. Runs in the browser. */
function faults(): string[] {
	const found: string[] = [];
	const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
	const wide = document.documentElement.clientWidth;
	const isCut = (one: Element) => {
		if (!one.checkVisibility({ visibilityProperty: true })) {
			return false;
		}
		for (let around = one.parentElement; around && !around.classList.contains("home"); around = around.parentElement) {
			if (getComputedStyle(around).overflowX !== "visible") {
				return false;
			}
		}
		return !one.closest("svg") && one.getBoundingClientRect().right > wide + 1;
	};
	const cut = [...document.querySelectorAll(".hero *, .sections *")].find(isCut);
	if (cut) {
		found.push(`wider than the screen: ${cut.outerHTML.slice(0, 80)}`);
	}
	if (box(".start .call").bottom > innerHeight) {
		found.push("the button is below the first screen");
	}
	const start = document.querySelector(".pc-header-inner") as HTMLElement;
	const left = Math.min(box(".hero-text").left, box(".sheet").left);
	if (Math.abs(box(".pc-header-inner").left + Number.parseFloat(getComputedStyle(start).paddingLeft) - left) > 1.5) {
		found.push("the header starts somewhere else than the page");
	}
	return found;
}
