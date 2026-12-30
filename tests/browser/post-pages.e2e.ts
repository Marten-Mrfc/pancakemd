import { expect, test } from "../support/test";

test("a tag and an author lead to a page with their posts", async ({ page }) => {
	await page.goto("/blog/sunset/");
	const title = page.locator(".pc-page-head");
	await title.getByRole("link", { name: "release" }).click();
	await expect(page).toHaveURL(/\/blog\/tags\/release\/$/);
	await expect(page.locator(".pc-post")).toHaveCount(2);
	await page.locator(".pc-post").first().getByRole("link", { name: "Ada Lovelace" }).click();
	await expect(page).toHaveURL(/\/blog\/authors\/ada\/$/);
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ada Lovelace");
	await expect(page.getByText("Maintainer")).toBeVisible();
	await page.getByRole("link", { name: "All posts" }).focus();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/blog\/$/);
});

test("the byline of a post stands under its title", async ({ page }) => {
	await page.goto("/blog/sunset/");
	const title = await page.getByRole("heading", { level: 1 }).boundingBox();
	const byline = await page.locator(".pc-page-head .pc-byline").boundingBox();
	expect(byline?.y).toBeGreaterThan((title?.y ?? Infinity) + (title?.height ?? 0));
});

test("a post leads to the older one and back to the list", async ({ page }) => {
	await page.goto("/blog/sunset/");
	const pager = page.locator(".pc-pager");
	await expect(pager.getByRole("link", { name: "All posts" })).toBeVisible();
	await pager.getByRole("link", { name: /Older post/ }).click();
	await expect(page).toHaveURL(/\/blog\/dimming\/$/);
	await expect(pager.getByRole("link", { name: /Newer post/ })).toBeVisible();
});

test("the list of a blog leads to its archive and to all tags", async ({ page }) => {
	await page.goto("/blog/");
	await page.getByRole("link", { name: "Archive" }).click();
	await expect(page.getByRole("heading", { level: 2 })).toHaveText(["2026", "2025"]);
	await page.getByRole("link", { name: "All posts" }).click();
	await page.getByRole("link", { name: "Tags" }).click();
	await expect(page.getByText("What is new in each version of Lantern.")).toBeVisible();
});
