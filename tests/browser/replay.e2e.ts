import { expect, test } from "../support/test";

test("plays when it comes into view, can be paused and moved, and ends with everything visible", async ({ page }) => {
	await page.goto("/interactive/replay/");
	const replay = page.locator("#add");
	const later = replay.locator(".pc-line[data-later]");
	await expect(replay.getByRole("button", { name: "Pause" })).toBeVisible();
	expect(await later.count()).toBeGreaterThan(5);
	await replay.getByRole("button", { name: "Pause" }).click();
	const waiting = await later.count();
	await page.waitForTimeout(300);
	expect(await later.count()).toBe(waiting);
	const seek = replay.getByRole("slider", { name: "Position" });
	await seek.focus();
	await page.keyboard.press("End");
	await expect(later).toHaveCount(0);
	await page.keyboard.press("ArrowLeft");
	await expect(replay.getByRole("button", { name: "Play" })).toBeVisible();
	await replay.getByRole("button", { name: "Play" }).click();
	await expect(seek).toHaveValue("1");
	await expect(replay.locator(".pc-line[data-typing]")).toHaveCount(0);
});

test.describe("reduced motion", () => {
	test.use({ contextOptions: { reducedMotion: "reduce" } });

	test("shows the whole session and still plays on request", async ({ page }) => {
		await page.goto("/interactive/replay/");
		const replay = page.locator("#add");
		await expect(replay.locator(".pc-line[data-later]")).toHaveCount(0);
		await replay.getByRole("button", { name: "Play" }).click();
		await expect(replay.locator(".pc-line[data-later]").first()).toBeAttached();
	});
});
