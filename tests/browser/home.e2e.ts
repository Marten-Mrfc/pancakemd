import { expect, test } from "../support/test";

const HOME = "/layout/home/";

test("the first links are buttons and the first picture sits beside the title", async ({ page }) => {
	await page.goto(HOME);
	const hero = page.locator(".pc-hero");
	await expect(hero.getByRole("link")).toHaveText(["Read the guide", "See all components"]);
	const title = await hero.getByRole("heading", { level: 1 }).boundingBox();
	const picture = await hero.locator("img").boundingBox();
	expect(picture?.x).toBeGreaterThan((title?.x ?? 0) + (title?.width ?? 0) / 2);
	await expect(page.locator(".pc-toc, .pc-sidebar-slot").first()).toBeHidden();
});

test("one command at the start stands beside the buttons", async ({ page }) => {
	await page.goto("/layout/home-plain/");
	const start = page.locator(".pc-hero-start");
	const button = await start.getByRole("link", { name: "Read the guide" }).boundingBox();
	const command = await start.getByText("lantern start").boundingBox();
	expect(command?.x).toBeGreaterThan((button?.x ?? 0) + (button?.width ?? 0));
	expect(Math.abs((command?.y ?? 0) - (button?.y ?? 0))).toBeLessThan(40);
});

test("the command is readable when a picture sits beside the title", async ({ page }) => {
	await page.goto(HOME);
	const command = await page.locator(".pc-hero-start .pc-code").boundingBox();
	expect(command?.width).toBeGreaterThan(200);
});

test("a showcase shows one part at a time, by mouse and keyboard", async ({ page }) => {
	await page.goto(HOME);
	const showcase = page.locator('[data-pc-showcase="pick"]');
	const code = showcase.getByText("lamps:");
	await expect(code).toBeHidden();
	await showcase.getByText("A schedule is a short text file").click();
	await expect(code).toBeVisible();
	await expect(showcase.locator("img").first()).toBeHidden();
	expect(new URL(page.url()).hash).toBe("");
	await showcase.getByRole("link", { name: "Follow it in the log" }).focus();
	await expect(showcase.getByText("19:42 porch")).toBeVisible();
	await expect(code).toBeHidden();
});

test("on a phone every part of a showcase can be read", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto(HOME);
	await expect(page.locator('[data-pc-showcase="pick"]').getByText("lamps:")).toBeVisible();
	await expect(page.locator('[data-pc-showcase="pick"]').getByText("19:42 porch")).toBeVisible();
});

test("the picture follows the text while scrolling", async ({ page }) => {
	await page.goto(HOME);
	const part = (name: string) => page.locator(".pc-showcase-part").filter({ hasText: name });
	await part("The lamp answers").locator(".pc-showcase-text").evaluate((text) => text.scrollIntoView({ block: "center" }));
	await expect(part("The lamp answers").locator("img")).toBeVisible();
	await expect(part("The clock wakes up").locator("img")).toBeHidden();
});

test("a picture with a dark version goes beside the text as one", async ({ page }) => {
	await page.goto(HOME);
	const visual = page.locator('[data-pc-showcase="pick"] .pc-showcase-visual').first();
	await expect(visual.locator("img")).toHaveCount(2);
});
