import { expect, test } from "../support/test";

const ROUTE = "/blocks/details/";

/** As if the reader was here before the last change, when two blocks had another text. */
async function visitBefore(page: import("@playwright/test").Page): Promise<void> {
	await page.goto(ROUTE);
	await page.waitForFunction((route) => localStorage.getItem("pc-seen")?.includes(route), ROUTE);
	await page.evaluate((route) => {
		const visits = JSON.parse(localStorage.getItem("pc-seen") ?? "{}");
		const marks = visits[route][1].split(" ");
		visits[route] = [Date.UTC(2020, 0, 31, 12), marks.toSpliced(1, 1, "old").toSpliced(-1, 1).join(" ")];
		localStorage.setItem("pc-seen", JSON.stringify(visits));
	}, ROUTE);
}

test("a reader who comes back sees which parts changed", async ({ page }) => {
	await visitBefore(page);
	await page.reload();
	const box = page.locator(".pc-seen");
	await expect(box).toContainText("2 parts of this page changed since you read it on January 31, 2020.");
	await expect(page.locator("[data-pc-new]")).toHaveCount(2);
	await box.getByRole("button", { name: "Show" }).click();
	await expect(page.locator("[data-pc-new]").first()).toBeInViewport();
	await box.getByRole("button", { name: "Next one" }).click();
	await expect(page.locator("[data-pc-new]").last()).toBeInViewport();
	await box.getByRole("button", { name: "Close" }).click();
	await expect(box).toHaveCount(0);
	await expect(page.locator("[data-pc-new]")).toHaveCount(0);
});

test("a first visit and a page that stayed the same say nothing", async ({ page }) => {
	await page.goto(ROUTE);
	await page.waitForFunction((route) => localStorage.getItem("pc-seen")?.includes(route), ROUTE);
	await page.reload();
	await page.waitForLoadState("networkidle");
	await expect(page.locator(".pc-seen")).toHaveCount(0);
});
