import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/blocks/details/"));

test("opens and closes with the keyboard", async ({ page }) => {
	const block = page.locator("details", { hasText: "Why does the lamp flicker?" });
	await block.locator("summary").focus();
	await page.keyboard.press("Enter");
	await expect(block.getByText("The driver retries")).toBeVisible();
	await page.keyboard.press("Space");
	await expect(block.getByText("The driver retries")).toBeHidden();
});

test("open and id options reach the page", async ({ page }) => {
	await expect(page.getByText("This one starts expanded.")).toBeVisible();
	await expect(page.locator("details#power-loss")).toHaveCount(1);
});
