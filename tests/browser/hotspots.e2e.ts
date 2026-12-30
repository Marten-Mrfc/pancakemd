import { expect, test } from "../support/test";

const ROUTE = "/interactive/hotspots/";

test("hover previews, click keeps the card open, a click outside closes it", async ({ page }) => {
	await page.goto(ROUTE);
	const root = page.locator("#hotspots-1");
	const card = root.locator(".pc-hotspots-card");
	const pin = root.getByRole("button", { name: "1: Rooms" });
	await pin.hover();
	await expect(card).toContainText("grouped by room");
	await page.mouse.move(0, 0);
	await expect(card).toHaveCount(0);
	await pin.click();
	await page.mouse.move(0, 0);
	await page.waitForTimeout(300);
	await expect(card).toBeVisible();
	await root.getByRole("button", { name: "3: Colour" }).click();
	await expect(card).toHaveCount(1);
	await expect(card).toContainText("level of the lamp");
	await page.getByRole("heading", { level: 1 }).click();
	await expect(card).toHaveCount(0);
});

test("the keyboard reaches a link in the card, Escape goes back to the pin", async ({ page }) => {
	await page.goto(ROUTE);
	const root = page.locator("#hotspots-1");
	const pin = root.getByRole("button", { name: "1: Rooms" });
	await root.scrollIntoViewIfNeeded();
	await page.locator(".pc-actions-more").focus();
	await page.keyboard.press("Tab");
	await expect(pin).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(root.locator(".pc-hotspots-card a")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(pin).toBeFocused();
	await expect(pin).toHaveAttribute("aria-expanded", "false");
});

test("cards stay on the image and the screen", async ({ page }) => {
	await page.goto(ROUTE);
	const root = page.locator("#hotspots-3");
	const stage = await root.locator(".pc-hotspots-stage").boundingBox();
	for (const pin of await root.locator(".pc-hotspots-pin").all()) {
		await pin.click();
		await page.waitForTimeout(300);
		const card = await root.locator(".pc-hotspots-card:not([inert])").boundingBox();
		expect(card?.x).toBeGreaterThanOrEqual((stage?.x ?? 0) - 1);
		expect((card?.x ?? 0) + (card?.width ?? 0)).toBeLessThanOrEqual((stage?.x ?? 0) + (stage?.width ?? 0) + 1);
	}
});

test("a phone shows the list and marks the entry", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 700 });
	await page.goto(ROUTE);
	const root = page.locator("#hotspots-1");
	await root.getByRole("button", { name: "2: Level" }).click();
	await expect(root.locator("li[data-active]")).toContainText("drag to change");
	await expect(root.locator("li[data-active]")).toBeInViewport();
	await expect(root.locator(".pc-hotspots-card")).toBeHidden();
});

test("the list shows when the image fails", async ({ page }) => {
	await page.goto(ROUTE);
	const root = page.locator("#hotspots-4");
	await root.scrollIntoViewIfNeeded();
	await expect(root).toHaveAttribute("data-failed", "");
	await expect(root.getByText("the list takes over")).toBeVisible();
	await expect(root.locator(".pc-hotspots-pin")).toBeHidden();
});
