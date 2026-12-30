import { expect, test } from "../support/test";

test("a search preview brings the styles of a component that this page does not have", async ({ page }) => {
	await page.goto("/layout/headings/");
	const styles = page.locator('style[data-pc-css="Wizard"]');
	await expect(styles).toHaveCount(0);
	await page.keyboard.press("Control+k");
	await page.keyboard.type("wizard");
	await expect(page.locator(".pc-search-page .pc-wizard").first()).toBeVisible();
	await expect(styles).toHaveCount(1);
});
