import { expect, test } from "../support/test";

const ROUTE = "/interactive/spoiler/";

test("opens and closes with the mouse and the keyboard", async ({ page }) => {
	await page.goto(ROUTE);
	const spoiler = page.locator("#spoiler-1");
	const body = spoiler.locator(".pc-spoiler-body");
	await expect(body).toBeHidden();
	await expect(spoiler.getByText("3 blocks, including 1 code block")).toBeVisible();
	await spoiler.getByText("Show me anyway").click();
	await expect(body).toBeVisible();
	await spoiler.getByText("Hide again").click();
	await expect(body).toBeHidden();
	await page.keyboard.press("Enter");
	await expect(spoiler).toHaveAttribute("open", "");
});

test("a second click reverses while it still opens", async ({ page }) => {
	await page.goto(ROUTE);
	const spoiler = page.locator("#spoiler-1");
	const closed = await spoiler.evaluate((element: HTMLElement) => element.offsetHeight);
	await spoiler.locator("summary").evaluate((summary: HTMLElement) => {
		summary.click();
		summary.click();
	});
	await expect(spoiler).not.toHaveAttribute("open");
	await expect.poll(() => spoiler.evaluate((element: HTMLElement) => element.offsetHeight)).toBe(closed);
});

test("a link to a heading inside opens it, also when it was closed again", async ({ page }) => {
	await page.goto(ROUTE);
	const spoiler = page.locator("#spoiler-1");
	const heading = page.locator("#edit-the-firmware-settings-by-hand");
	for (let i = 0; i < 2; i++) {
		await page.getByRole("link", { name: "a heading inside" }).click();
		await expect(spoiler).toHaveAttribute("open", "");
		await expect(heading).toBeInViewport();
		await spoiler.locator("summary").click();
	}
	await page.goto(`${ROUTE}#edit-the-firmware-settings-by-hand`);
	await page.reload();
	await expect(spoiler).toHaveAttribute("open", "");
	await expect(heading).toBeInViewport();
});

test("hiding a long section from its end keeps the card in view", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 420 });
	await page.goto(ROUTE);
	const spoiler = page.locator("#spoiler-1");
	await spoiler.locator("summary").click();
	await spoiler.locator(".pc-spoiler-body > :last-child").evaluate((element) => element.scrollIntoView({ block: "end" }));
	await spoiler.locator("summary").click();
	await expect(spoiler.locator("summary")).toBeInViewport();
});

test("a search for hidden text opens it", async ({ page }) => {
	await page.goto(`${ROUTE}#:~:text=Stop%20the%20lamp%20first`);
	await expect(page.locator("#spoiler-1")).toHaveAttribute("open", "");
	await expect(page.locator("#spoiler-2")).not.toHaveAttribute("open");
});

test("the blurred copy cannot be found instead of the hidden text", async ({ page }) => {
	await page.goto(ROUTE);
	await expect(page.locator(".pc-spoiler-preview").first()).toContainText("potS eht pmal");
	await expect(page.locator(".pc-spoiler-preview").first()).not.toContainText("Stop the lamp");
});
