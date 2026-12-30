import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/interactive/chart/"));

test("a line chart reads out values under the pointer and with the arrow keys", async ({ page }) => {
	const plot = page.getByRole("group", { name: "Lamps turned on per month" });
	const card = plot.getByRole("status");
	const box = await plot.boundingBox();
	if (!box) {
		throw new Error("the plot is not visible");
	}
	await plot.hover({ position: { x: 2, y: 40 } });
	await expect(card).toHaveText("Jan1,240 Kitchen180 Garden610 Hall");
	await plot.hover({ position: { x: box.width - 2, y: 40 } });
	await expect(card).toContainText("Aug");
	const right = await card.boundingBox();
	expect((right?.x ?? 0) + (right?.width ?? 0)).toBeLessThanOrEqual(box.x + box.width);
	await page.mouse.move(0, 0);
	await expect(card).toBeEmpty();
	await page.keyboard.press("Tab");
	await plot.press("Home");
	await plot.press("ArrowRight");
	await expect(card).toContainText("Feb");
	await plot.press("Escape");
	await expect(card).toBeEmpty();
});

test("bars keep their proportions, also below zero, and the table is there", async ({ page }) => {
	const bars = page.getByRole("img", { name: "Power by lamp" }).locator(".pc-chart-bar");
	await bars.last().scrollIntoViewIfNeeded();
	const width = async (i: number) => (await bars.nth(i).boundingBox())?.width ?? 0;
	await expect.poll(async () => (await width(2)) / (await width(0))).toBeCloseTo(3, 1);
	await page.getByText("Show the numbers").first().click();
	await expect(page.getByRole("cell", { name: "7.5 W" })).toBeVisible();
	const below = page.locator(".pc-chart").last().locator(".pc-chart-bar");
	await below.last().scrollIntoViewIfNeeded();
	const [first, second] = [await below.nth(0).boundingBox(), await below.nth(1).boundingBox()];
	expect((first?.x ?? 0) + (first?.width ?? 0)).toBeCloseTo(second?.x ?? 0, 0);
});
