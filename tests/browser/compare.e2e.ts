import type { Locator } from "@playwright/test";
import { expect, test } from "../support/test";

const at = (root: Locator) => root.evaluate((element) => Number(getComputedStyle(element).getPropertyValue("--pc-compare-at")));

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/interactive/compare/");
});

test("follows a drag that starts anywhere on the image", async ({ page }) => {
	const root = page.locator(".pc-compare").first();
	const box = await root.boundingBox();
	if (!box) {
		throw new Error("not visible");
	}
	const point = (percent: number) => [box.x + (box.width * percent) / 100, box.y + 100] as const;
	await page.mouse.move(...point(20));
	await page.mouse.down();
	await expect.poll(() => at(root)).toBe(20);
	await page.mouse.move(...point(75));
	await expect.poll(() => at(root)).toBe(75);
	await page.mouse.up();
	await page.mouse.move(...point(10));
	expect(await at(root)).toBe(75);
	await expect(root.getByRole("slider")).toHaveAttribute("aria-valuetext", "75% Light");
});

test("arrow keys move the handle the way they point", async ({ page }) => {
	const first = page.locator(".pc-compare").first();
	await first.getByRole("slider").focus();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("PageUp");
	await expect.poll(() => at(first)).toBe(62);
	await page.keyboard.press("Home");
	await expect.poll(() => at(first)).toBe(0);
	const vertical = page.locator(".pc-compare").nth(1);
	await vertical.getByRole("slider").focus();
	await page.keyboard.press("ArrowDown");
	await expect.poll(() => at(vertical)).toBe(32);
	await page.keyboard.press("End");
	await expect.poll(() => at(vertical)).toBe(100);
});

test("hover needs no click, code keeps its text selectable", async ({ page }) => {
	const hover = page.locator(".pc-compare").nth(2);
	await hover.scrollIntoViewIfNeeded();
	const box = await hover.boundingBox();
	await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 4, (box?.y ?? 0) + 50);
	await expect.poll(() => at(hover)).toBe(25);
	const code = page.locator(".pc-compare").nth(3);
	await code.getByText("fade").first().click({ clickCount: 2 });
	expect(await at(code)).toBe(50);
});

test.describe("on a touch screen", () => {
	test.use({ hasTouch: true });
	test("a tap moves the handle", async ({ page }) => {
		const root = page.locator(".pc-compare").first();
		const box = await root.boundingBox();
		await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) * 0.8, (box?.y ?? 0) + 80);
		await expect.poll(() => at(root)).toBe(80);
	});
});
