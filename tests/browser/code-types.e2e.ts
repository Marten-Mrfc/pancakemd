import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/code/types/"));

test("pointing at a name shows its type and what the author wrote", async ({ page }) => {
	const block = page.locator(".pc-code", { hasText: "porch.ts" });
	await block.locator(".pc-type", { hasText: "fade" }).hover();
	const card = page.locator(".pc-type-card:popover-open");
	await expect(card).toHaveCount(1);
	await expect(card).toContainText("function fade(lamp: Lamp");
	await expect(card).toContainText("Fades a lamp to another level.");
	await block.locator(".pc-type", { hasText: "level" }).first().hover();
	await expect(card).toContainText("From 0 to 100.");
	await page.mouse.move(0, 0);
	await expect(card).toHaveCount(0);
});

test("a block is one stop for Tab, and arrow keys go along its names", async ({ page }) => {
	const block = page.locator(".pc-code", { hasText: "porch.ts" });
	const names = block.getByRole("button").and(page.locator(".pc-type"));
	const card = page.locator(".pc-type-card:popover-open");
	await expect(names).toHaveCount(1);
	await page.locator("#pc-main").focus();
	await expect(async () => {
		await page.keyboard.press("Tab");
		await expect(names).toBeFocused({ timeout: 50 });
	}).toPass({ intervals: [0] });
	await expect(card).toContainText("const porch: Lamp | undefined");
	await expect(card).toContainText("Left and right arrow");
	await expect(names).toHaveAccessibleDescription(/const porch: Lamp \| undefined\s*$/);
	await expect(block.getByRole("toolbar", { name: "Left and right arrow: other names" })).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await expect(names).toHaveText("lamps");
	await expect(names).toBeFocused();
	await expect(card).toContainText("Map<string, Lamp>");
	await expect(card).not.toContainText("Left and right arrow");
	await page.keyboard.press("End");
	await expect(names).toHaveText("porch");
	await page.keyboard.press("Escape");
	await expect(card).toHaveCount(0);
	await expect(names).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(card).toHaveCount(1);
	await page.keyboard.press("Tab");
	await expect(card).toHaveCount(0);
});

test("the copied code has no types in it", async ({ page }) => {
	const block = page.locator(".pc-code", { hasText: "porch.ts" });
	await block.locator(".pc-type").first().hover();
	await expect(page.locator(".pc-type-card:popover-open")).toHaveCount(1);
	const button = block.locator(".pc-copy:not(.pc-wrap)");
	await button.click();
	await expect(button).toHaveAttribute("data-copied");
	const text = await page.evaluate(() => navigator.clipboard.readText());
	expect(text).toMatch(/^const porch = lamps\.get\("porch"\);\n/);
	expect(text).not.toMatch(/undefined|cut|interface/);
});

test.describe("on a touch screen", () => {
	test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

	test("a tap opens the card, and a second tap closes it", async ({ page }) => {
		const name = page.locator(".pc-type", { hasText: "fade" }).first();
		const card = page.locator(".pc-type-card:popover-open");
		await name.tap();
		await expect(card).toContainText("Fades a lamp");
		const box = await card.boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(390);
		await name.tap();
		await expect(card).toHaveCount(0);
		await name.tap();
		await page.locator("h1").tap();
		await expect(card).toHaveCount(0);
	});
});
