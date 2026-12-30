import { expect, test } from "../support/test";

const ROUTE = "/interactive/term/";

test("hover opens the card after a moment, and the pointer can move into it", async ({ page }) => {
	await page.goto(ROUTE);
	const term = page.getByRole("link", { name: "scene", exact: true }).first();
	const card = page.locator("#tip-scene");
	await term.hover();
	await expect(card).toBeHidden({ timeout: 50 });
	await expect(card).toBeVisible();
	await card.hover();
	await page.waitForTimeout(300);
	await expect(card).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(card).toBeHidden();
});

test("moving to the next term leaves one card open", async ({ page }) => {
	await page.goto(ROUTE);
	await page.getByRole("link", { name: "scene", exact: true }).first().hover();
	await expect(page.locator("#tip-scene")).toBeVisible();
	await page.getByRole("link", { name: "level", exact: true }).hover();
	await expect(page.locator("#tip-level")).toBeVisible();
	await expect(page.locator(".pc-term-card:popover-open")).toHaveCount(1);
});

test("keyboard: focus opens, Tab goes into the card, Escape comes back", async ({ page }) => {
	await page.goto(ROUTE);
	await page.locator("#tip-scene").evaluate((card) => (card.previousElementSibling as HTMLElement).focus());
	await page.keyboard.press("Shift");
	await page.locator("main a.pc-term").first().focus();
	await expect(page.locator("#tip-scene")).toBeVisible();
	await page.keyboard.press("Tab");
	await expect(page.locator("#tip-scene a")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(page.locator("#tip-scene")).toBeHidden();
	await expect(page.locator("main a.pc-term").first()).toBeFocused();
});

test("keyboard: a term that scrolls into view keeps its card open, until the page scrolls on", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 260 });
	await page.goto(ROUTE);
	const term = page.locator("main a.pc-term").last();
	const card = page.locator(`#tip-${await term.getAttribute("data-term")}`);
	await page.keyboard.press("Shift");
	await term.focus();
	await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
	await expect(card).toBeVisible();
	await expect(card).toBeInViewport();
	await page.keyboard.press("Tab");
	await expect(card.getByRole("link")).toBeFocused();
	await page.evaluate(() => scrollBy(0, -60));
	await expect(card).toBeHidden();
	await expect(term).toBeFocused();
});

test.describe("on a touch screen", () => {
	test.use({ hasTouch: true, viewport: { width: 360, height: 700 } });
	test("the first tap opens the card inside the screen, the second follows the link", async ({ page }) => {
		await page.goto(ROUTE);
		const term = page.locator('main a.pc-term[data-term="level"]').first();
		await term.tap();
		const box = await page.locator("#tip-level").boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
		await term.tap();
		await page.waitForURL("**/glossary/level/");
	});
});

test("the glossary filters by title, alias and text", async ({ page }) => {
	await page.goto("/glossary/");
	const input = page.getByRole("searchbox", { name: "Filter terms" });
	await input.fill("preset");
	await expect(page.locator(".pc-glossary-entry:visible")).toHaveCount(1);
	await expect(page.locator(".pc-glossary-count")).toHaveText("1 term");
	await input.fill("zzz");
	await expect(page.locator(".pc-glossary-count")).toHaveText('No term matches "zzz"');
	await input.press("Escape");
	await expect(page.locator(".pc-glossary-entry:visible")).toHaveCount(5);
	await expect(page.locator("#term-fade")).toContainText("Used in Scene, Term");
});

test("a term without a page leads to its place in the glossary", async ({ page }) => {
	await page.goto("/glossary/scene/");
	await page.goto("/glossary/#term-hub");
	const hub = page.locator("#term-hub");
	await expect(hub).toBeInViewport();
	await expect(hub.getByRole("link", { name: "Hub" })).toHaveAttribute("href", "/glossary/#term-hub");
});
