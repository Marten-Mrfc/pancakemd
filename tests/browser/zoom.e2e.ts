import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/interactive/zoom/"));

test("opens from the mouse and the keyboard, and gives the focus back", async ({ page }) => {
	const image = page.getByRole("button", { name: "Enlarge: Control panel with a menu and four lamps" });
	await image.click();
	const dialog = page.getByRole("dialog");
	const large = dialog.locator("img");
	await expect(large).toBeVisible();
	await expect.poll(async () => (await large.boundingBox())?.width).toBeGreaterThan(1100);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(image).toBeFocused();
	await page.keyboard.press("Enter");
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toHaveCount(0);
	await expect(image).toBeVisible();
});

test("wheel zooms in, a drag moves, a click closes", async ({ page }) => {
	await page.getByRole("button", { name: "Enlarge: Control panel with a menu and four lamps" }).click();
	const large = page.getByRole("dialog").locator("img");
	await page.waitForTimeout(400);
	const before = await large.boundingBox();
	await page.mouse.move(640, 400);
	await page.mouse.wheel(0, -400);
	await expect.poll(async () => (await large.boundingBox())?.width).toBeGreaterThan((before?.width ?? 0) * 2);
	const zoomed = await large.boundingBox();
	await page.mouse.down();
	await page.mouse.move(700, 420, { steps: 3 });
	await page.mouse.up();
	expect((await large.boundingBox())?.x).toBeCloseTo((zoomed?.x ?? 0) + 60, 0);
	await page.mouse.click(300, 300);
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("buttons zoom and move the image, for readers who cannot drag or turn a wheel", async ({ page }) => {
	await page.getByRole("button", { name: "Enlarge: Control panel with a menu and four lamps" }).click();
	const dialog = page.getByRole("dialog");
	const large = dialog.locator("img");
	const button = (name: string) => dialog.getByRole("button", { name });
	await expect(button("Close")).toBeFocused();
	await expect(button("Zoom out")).toHaveAttribute("aria-disabled", "true");
	await expect(button("Move right")).toBeHidden();
	await page.keyboard.press("Tab");
	await expect(button("Zoom out")).toBeFocused();
	await page.waitForTimeout(400);
	const left = async () => (await large.boundingBox())?.x ?? 0;
	await button("Zoom in").click();
	await button("Zoom in").click();
	await expect(dialog.getByRole("status")).toHaveText("196%");
	await page.waitForTimeout(400);
	const before = await left();
	await button("Move right").click();
	await expect.poll(left).toBeCloseTo(before - 60, 0);
	await button("Zoom out").click();
	await button("Zoom out").click();
	await expect(button("Move right")).toBeHidden();
	await expect(dialog).toBeVisible();
});

test("leaves small images, links and marked images alone", async ({ page }) => {
	await expect(page.locator("[data-pc-zoom]")).toHaveCount(2);
	await page.getByRole("link", { name: "Control panel that links to the video page" }).click();
	await page.waitForURL("**/interactive/video/");
});

test("the caption stays below the image and leaves when the reader zooms in", async ({ page }) => {
	await page.getByRole("button", { name: "Enlarge: Control panel in dark colours" }).click();
	const dialog = page.getByRole("dialog");
	const caption = dialog.locator("figcaption");
	await expect(caption).toHaveText("The same lamps at night");
	await page.waitForTimeout(400);
	const image = await dialog.locator("img").boundingBox();
	const text = await caption.boundingBox();
	expect((image?.y ?? 0) + (image?.height ?? 0)).toBeLessThanOrEqual(text?.y ?? 0);
	await page.keyboard.press("+");
	await expect(caption).toHaveCSS("opacity", "0");
});
