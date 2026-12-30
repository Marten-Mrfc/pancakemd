import { expect, test } from "@playwright/test";

test("an unknown address suggests the closest page and opens search", async ({ page }) => {
	const response = await page.goto("/layout/long-pag/");
	expect(response?.status()).toBe(404);
	await expect(page.getByRole("main").getByRole("link", { name: "Long page" })).toHaveAttribute("href", "/layout/long-page/");
	await expect(page.getByRole("main")).toContainText("/layout/long-page/");
	await page.getByRole("button", { name: "Search the docs" }).click();
	await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
});

test("an old address with a number leads to the page itself", async ({ page }) => {
	await page.goto("/2-layout/03-long-page.html?a=b#end");
	await expect(page).toHaveURL(/\/layout\/long-page\/\?a=b#end$/);
	await page.goBack();
	await expect(page).not.toHaveURL(/03-long-page/);
});
