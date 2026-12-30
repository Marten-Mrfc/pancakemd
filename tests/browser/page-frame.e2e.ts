import { expect, test } from "../support/test";

test("a page three levels deep shows its path", async ({ page }) => {
	await page.goto("/layout/deep/deeper/page/");
	const path = page.getByRole("navigation", { name: "You are here" });
	await expect(path.getByRole("listitem")).toHaveText(["Layout", "Deep", "Deeper"]);
	await expect(path.getByRole("link", { name: "Deep" })).toHaveAttribute("href", "/layout/deep/");
});

test("the AI disclosure explains itself on request", async ({ page }) => {
	await page.goto("/layout/deep/deeper/page/");
	const text = page.getByText("AI wrote this page. A person checked it");
	await expect(text).toBeHidden();
	await page.getByRole("button", { name: "AI draft, reviewed by a person" }).press("Enter");
	await expect(text).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(text).toBeHidden();
});

test("layouts leave out the columns they do not need", async ({ page }) => {
	await page.goto("/layout/wide/");
	await expect(page.locator(".pc-sidebar")).toBeVisible();
	await expect(page.locator(".pc-toc-nav")).toHaveCount(0);
	await page.goto("/layout/centered/");
	await expect(page.locator(".pc-sidebar a")).toHaveCount(0);
	await expect(page.locator(".pc-toc-nav")).toBeVisible();
});

test("the title area leaves the text high on the page and nothing overlaps", async ({ page }) => {
	await page.goto("/layout/wide/");
	const box = async (selector: string) => {
		const found = await page.locator(selector).first().boundingBox();
		expect(found, selector).not.toBeNull();
		return found as NonNullable<typeof found>;
	};
	const [title, actions] = [await box("main h1"), await box(".pc-actions")];
	expect(actions.x).toBeGreaterThanOrEqual(title.x + title.width);
	expect(Math.abs(actions.y - title.y)).toBeLessThan(12);
	await page.setViewportSize({ width: 360, height: 740 });
	const [narrow, icons] = [await box("main h1"), await box(".pc-actions")];
	expect(icons.x).toBeGreaterThanOrEqual(narrow.x + narrow.width);
	expect(icons.x + icons.width).toBeLessThanOrEqual(360);
	await expect(page.getByRole("button", { name: "Copy page" })).toBeVisible();
	await page.goto("/layout/home/");
	const [text, buttons] = [await box(".pc-hero-lead"), await box(".pc-buttons")];
	expect(buttons.y - (text.y + text.height)).toBeGreaterThan(16);
});

test("a page shorter than the window has its footer at the end", async ({ page }) => {
	await page.setViewportSize({ width: 1400, height: 5000 });
	await page.goto("/code/logs/");
	const footer = await page.locator(".pc-footer").boundingBox();
	const height = await page.evaluate(() => innerHeight);
	expect(Math.round((footer?.y ?? 0) + (footer?.height ?? 0))).toBe(height);
});

test("without a sidebar, the header gets its line once the page has moved", async ({ page }) => {
	await page.goto("/layout/centered/");
	await expect(page.locator(".pc-header")).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
	await page.setViewportSize({ width: 1400, height: 500 });
	await page.mouse.wheel(0, 600);
	await expect(page.locator(".pc-header")).not.toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
});

test("a long title has the whole width of a phone, with the actions below it", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto("/blog/dimming/");
	const [title, actions, main] = await Promise.all(["main h1", ".pc-actions", ".pc-content"].map((selector) => page.locator(selector).first().boundingBox()));
	expect(title?.width).toBe(main?.width);
	expect(actions?.y ?? 0).toBeGreaterThan((title?.y ?? 0) + (title?.height ?? 0));
	await expect(page.getByText("Copy page", { exact: true })).toBeInViewport();
	await page.setViewportSize({ width: 320, height: 740 });
	await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
	const isCut = await page.locator(".pc-header-start > .pc-brand span").evaluate((name) => name.scrollWidth > name.clientWidth);
	expect(isCut).toBe(false);
});
