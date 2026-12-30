import { expect, test } from "../support/test";

test("the filter shows posts with a tag and keeps the choice in the address", async ({ page }) => {
	await page.goto("/blog/");
	const list = page.locator(".pc-posts").first();
	await expect(list.locator(".pc-post:visible")).toHaveCount(3);
	await list.getByRole("button", { name: "release" }).focus();
	await page.keyboard.press("Enter");
	await expect(list.locator(".pc-post:visible")).toHaveCount(2);
	await expect(page).toHaveURL(/\/blog\/\?tag=release$/);
	await page.reload();
	await expect(list.locator(".pc-post:visible")).toHaveCount(2);
	await expect(list.getByRole("button", { name: "release" })).toHaveAttribute("aria-pressed", "true");
	await list.getByRole("button", { name: "All" }).click();
	await expect(page).toHaveURL(/\/blog\/$/);
	await list.getByRole("link", { name: "Hello" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Hello" })).toBeVisible();
});
