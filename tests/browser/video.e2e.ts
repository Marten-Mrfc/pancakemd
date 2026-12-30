import type { Locator } from "@playwright/test";
import { expect, test } from "../support/test";

const isPaused = (video: Locator) => video.evaluate((element: HTMLVideoElement) => element.paused);

test.beforeEach(({ page }) => page.goto("/interactive/video/"));

test("a silent clip plays in view, stops out of view and stays stopped by hand", async ({ page }) => {
	const video = page.locator("video").first();
	await expect.poll(() => isPaused(video)).toBe(false);
	await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
	await expect.poll(() => isPaused(video)).toBe(true);
	await page.evaluate(() => scrollTo(0, 0));
	await expect.poll(() => isPaused(video)).toBe(false);
	await video.click();
	await expect.poll(() => isPaused(video)).toBe(true);
	await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
	await page.waitForTimeout(100);
	await page.evaluate(() => scrollTo(0, 0));
	await page.waitForTimeout(200);
	expect(await isPaused(video)).toBe(true);
});

test("a video with sound waits, seeks by chapter and by key", async ({ page }) => {
	const player = page.locator(".pc-video").nth(1);
	const video = player.locator("video");
	await player.scrollIntoViewIfNeeded();
	await page.waitForTimeout(200);
	expect(await isPaused(video)).toBe(true);
	const position = player.getByRole("slider", { name: "Position" });
	await player.locator(".pc-video-mark").nth(1).click();
	await expect(position).toHaveAttribute("aria-valuetext", "0:03 of 0:12, Second round");
	await position.focus();
	await page.keyboard.press("ArrowRight");
	await expect(position).toHaveAttribute("aria-valuetext", /^0:04 of/);
	await page.keyboard.press("k");
	await expect(player.getByRole("button", { name: "Pause" })).toBeVisible();
	await page.keyboard.press("m");
	await expect(player.getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");
	await player.getByRole("button", { name: "Captions" }).click();
	expect(await video.evaluate((element: HTMLVideoElement) => element.textTracks[0]?.mode)).toBe("hidden");
});

test("reduced motion waits for a click", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.reload();
	const player = page.locator(".pc-video").first();
	await page.waitForTimeout(300);
	expect(await isPaused(player.locator("video"))).toBe(true);
	await player.locator(".pc-video-start").click();
	await expect.poll(() => isPaused(player.locator("video"))).toBe(false);
});

test("another site is contacted only after a click", async ({ page }) => {
	const outside: string[] = [];
	await page.route(/youtube|vimeo/, (route) => {
		outside.push(route.request().url());
		return route.fulfill({ body: "<p>player</p>", contentType: "text/html" });
	});
	await page.reload();
	await page.getByRole("link", { name: "Big Buck Bunny" }).scrollIntoViewIfNeeded();
	expect(outside).toEqual([]);
	await page.getByRole("link", { name: "Big Buck Bunny" }).click();
	await expect(page.locator('iframe[title="Big Buck Bunny"]')).toBeFocused();
	expect(outside[0]).toContain("youtube-nocookie.com/embed/aqz-KE-bpKQ");
});
