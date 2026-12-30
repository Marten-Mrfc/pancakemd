import { DOCS_URL } from "../support/kitchen-sink";
import { expect, test } from "../support/test";

test.use({ baseURL: DOCS_URL });

test("the page with all pages prints without the button and the header", async ({ page }) => {
	await page.goto("/guide/start/");
	await page.goto("/print/");
	await page.getByRole("main").getByRole("link", { name: "Writing", exact: true }).first().click();
	await expect(page).toHaveURL(/\/print\/#p-guide-writing$/);
	await expect(page.locator("#p-guide-writing").getByRole("heading", { level: 1 })).toBeInViewport();
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	const button = page.getByRole("button", { name: "Print or save as PDF" });
	await expect(button).toBeVisible();
	await page.emulateMedia({ media: "print" });
	await expect(button).toBeHidden();
	await expect(page.locator(".pc-header")).toBeHidden();
});
