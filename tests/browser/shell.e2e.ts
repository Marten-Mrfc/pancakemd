import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";

const LONG = "/layout/long-page/";
const theme = (page: Page) =>
	page.evaluate(() => ({
		chosen: document.documentElement.dataset.pcTheme ?? null,
		dark: getComputedStyle(document.documentElement).backgroundColor,
	}));

test.describe("theme switch", () => {
	test.use({ colorScheme: "light" });

	test("switches, stays after a reload and goes back to following the system", async ({ page }) => {
		await page.goto("/");
		const light = await theme(page);
		const button = page.getByRole("button", { name: "Dark theme" });
		await expect(button).toHaveAttribute("aria-pressed", "false");
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", "true");
		expect((await theme(page)).chosen).toBe("dark");
		await page.reload();
		expect((await theme(page)).chosen).toBe("dark");
		await expect(button).toHaveAttribute("aria-pressed", "true");
		await button.click();
		await expect.poll(() => theme(page)).toEqual(light);
		await page.emulateMedia({ colorScheme: "dark" });
		await expect(button).toHaveAttribute("aria-pressed", "true");
	});

	test("follows a change in another tab", async ({ page, context }) => {
		await page.goto("/");
		const other = await context.newPage();
		await other.goto("/");
		await other.getByRole("button", { name: "Dark theme" }).click();
		await expect.poll(async () => (await theme(page)).chosen).toBe("dark");
	});
});

test.describe("menu on a phone", () => {
	test.use({ viewport: { width: 360, height: 740 } });

	test("opens, keeps the focus, closes with Escape and with a tap beside it", async ({ page }) => {
		await page.goto(LONG);
		const menu = page.getByRole("dialog", { name: "Menu" });
		const opener = page.getByRole("button", { name: "Menu", exact: true });
		await expect(menu).toBeHidden();
		await opener.focus();
		await page.keyboard.press("Enter");
		await expect(menu).toBeVisible();
		await expect(menu.getByRole("link", { name: "Long page" })).toHaveAttribute("aria-current", "page");
		for (let i = 0; i < 12; i++) {
			await page.keyboard.press("Tab");
			expect(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest(".pc-menu"))).toBe(true);
		}
		await page.keyboard.press("Escape");
		await expect(menu).toBeHidden();
		await expect(opener).toBeFocused();
		await opener.click();
		await page.mouse.click(350, 400);
		await expect(menu).toBeHidden();
	});

	test("gives the sidebar back when the window becomes wide", async ({ page }) => {
		await page.goto(LONG);
		await page.getByRole("button", { name: "Menu", exact: true }).click();
		await page.setViewportSize({ width: 1280, height: 800 });
		await expect(page.locator(".pc-sidebar-slot").getByRole("link", { name: "Prose" })).toBeVisible();
		await expect(page.getByRole("dialog")).toHaveCount(0);
	});

	test("shows the current section in the bar and jumps to another", async ({ page }) => {
		await page.goto(LONG);
		const bar = page.locator(".pc-toc-toggle");
		await bar.click();
		await page.locator(".pc-toc-list").getByRole("link", { name: "Section 6", exact: true }).click();
		await expect(bar).toHaveText(/Section 6/);
		await expect(bar).toHaveAttribute("aria-expanded", "false");
		const covered = await page.evaluate(() => {
			const heading = document.getElementById("section-6")?.getBoundingClientRect().top ?? 0;
			return heading < (document.querySelector(".pc-toc")?.getBoundingClientRect().bottom ?? 0);
		});
		expect(covered).toBe(false);
	});
});

/** Moves one finger over the screen, as slowly as a person would. */
async function drag(page: Page, from: { x: number; y: number }, by: { x?: number; y?: number }): Promise<void> {
	const session = await page.context().newCDPSession(page);
	const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: { x: number; y: number }[]) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
	await touch("touchStart", [from]);
	for (let step = 1; step <= 15; step++) {
		await touch("touchMove", [{ x: from.x + ((by.x ?? 0) * step) / 15, y: from.y + ((by.y ?? 0) * step) / 15 }]);
		await page.waitForTimeout(16);
	}
	await touch("touchEnd", []);
}

test.describe("with a finger", () => {
	test.skip(({ browserName }) => browserName !== "chromium", "sends touches through Chromium's own protocol");
	test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });

	test("the header gets out of the way on the way down and comes back on the way up", async ({ page }) => {
		await page.goto(LONG);
		const top = (selector: string) => page.locator(selector).evaluate((element) => Math.round(element.getBoundingClientRect().top));
		await drag(page, { x: 200, y: 700 }, { y: -500 });
		await expect.poll(() => top(".pc-header")).toBe(-56);
		await expect.poll(() => top(".pc-toc")).toBe(0);
		await drag(page, { x: 200, y: 300 }, { y: 150 });
		await expect.poll(() => top(".pc-header")).toBe(0);
		await expect.poll(() => top(".pc-toc")).toBe(56);
	});

	test("the menu can be pushed away, and opens again after that", async ({ page }) => {
		await page.goto(LONG);
		const menu = page.getByRole("dialog", { name: "Menu" });
		const opener = page.getByRole("button", { name: "Menu", exact: true });
		for (let i = 0; i < 2; i++) {
			await opener.tap();
			await expect(menu.getByRole("link", { name: "Long page" })).toBeInViewport();
			await page.waitForTimeout(400);
			await drag(page, { x: 300, y: 500 }, { x: -220 });
			await expect(menu).toBeHidden();
		}
	});
});

test("a link with items opens a list, also in the menu of a phone", async ({ page }) => {
	await page.goto(LONG);
	const link = page.getByRole("link", { name: "Lamp makers of the world" });
	await expect(link).toHaveCount(0);
	await page.getByRole("button", { name: "More", exact: true }).press("Enter");
	await expect(link).toBeInViewport();
	const box = await page.locator(".pc-site-links .pc-switch-list").boundingBox();
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(1280);
	await page.keyboard.press("Escape");
	await expect(link).toHaveCount(0);
	await page.setViewportSize({ width: 360, height: 740 });
	await page.getByRole("button", { name: "Menu", exact: true }).click();
	await expect(link).toHaveCount(1);
});

test("the brand, the sections and the text stand in the same columns on every page", async ({ page }) => {
	await page.setViewportSize({ width: 1600, height: 900 });
	const left = (selector: string) => page.locator(selector).first().evaluate((element) => Math.round(element.getBoundingClientRect().left));
	await page.goto(LONG);
	const [brand, sections] = [await left(".pc-brand"), await left(".pc-header-nav")];
	expect(Math.abs((await left("main h1")) - sections - 11)).toBeLessThanOrEqual(1);
	await page.goto("/layout/home/");
	expect([await left(".pc-brand"), await left(".pc-header-nav")]).toEqual([brand, sections]);
});

test("the way back to the top shows once the reader has gone down", async ({ page }) => {
	await page.goto(LONG);
	const back = page.getByRole("link", { name: "Back to top" });
	// Firefox does not know these animations yet, and always shows the link.
	const canHide = await page.evaluate(() => CSS.supports("animation-timeline: scroll()"));
	await expect(back).toHaveCount(canHide ? 0 : 1);
	await page.evaluate(() => scrollTo(0, 3000));
	await back.click();
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test("the pages can be reached on a phone without JavaScript", async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 360, height: 740 } });
	const page = await context.newPage();
	await page.goto(LONG);
	await page.getByRole("link", { name: "Pages" }).click();
	await expect(page.locator("#pc-sidebar").getByRole("link", { name: "Prose" })).toBeInViewport();
	await context.close();
});

test("the table of contents follows the reader and reaches the last section", async ({ page }) => {
	await page.goto(LONG);
	const current = page.locator(".pc-toc-list [aria-current]");
	await expect(current).toHaveCount(0);
	await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
	await expect(current).toHaveText((await page.locator(".pc-toc-list li a").last().textContent()) ?? "");
	await page.locator(".pc-toc-list a").nth(3).click();
	await expect(current).toHaveText((await page.locator(".pc-toc-list a").nth(3).textContent()) ?? "");
});

test("the skip link is the first stop and moves the focus past the navigation", async ({ page }) => {
	await page.goto(LONG);
	await page.keyboard.press("Tab");
	const skip = page.getByRole("link", { name: "Skip to content" });
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await page.keyboard.press("Enter");
	await expect(page.locator("#pc-main")).toBeFocused();
});
