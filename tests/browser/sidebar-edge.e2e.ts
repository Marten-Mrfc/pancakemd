import { expect, test } from "../support/test";

const ROUTE = "/layout/long-page/";

test("the sidebar gets wider with the pointer and the keyboard, and keeps its width", async ({ page }) => {
	await page.goto(ROUTE);
	const handle = page.getByRole("separator", { name: "Width of the sidebar" });
	const width = () => page.locator(".pc-sidebar-slot").evaluate((slot) => Math.round(slot.getBoundingClientRect().width));
	const start = await width();
	const box = await handle.boundingBox();
	const x = (box?.x ?? 0) + 10;
	await page.mouse.move(x, 500);
	await page.mouse.down();
	await page.mouse.move(x + 60, 500, { steps: 4 });
	await page.mouse.up();
	expect(await width()).toBe(start + 60);
	await handle.focus();
	await page.keyboard.press("ArrowLeft");
	expect(await width()).toBe(start + 44);
	await page.reload();
	expect(await width()).toBe(start + 44);
	await expect(handle).toHaveAttribute("aria-valuenow", String(start + 44));
	await handle.focus();
	await page.keyboard.press("Home");
	expect(await width()).toBe(start);
	for (let i = 0; i < 30; i++) {
		await page.keyboard.press("ArrowRight");
	}
	expect(await width()).toBe(480);
});

test("a click on the edge also changes the width, for readers who cannot drag", async ({ page }) => {
	await page.goto(ROUTE);
	const handle = page.getByRole("separator", { name: "Width of the sidebar" });
	const click = () => handle.click({ position: { x: 10, y: 300 } });
	await expect(handle).toHaveAttribute("aria-valuenow", "272");
	for (const width of ["344", "416", "480", "200", "272"]) {
		await click();
		await expect(handle).toHaveAttribute("aria-valuenow", width);
		await page.waitForTimeout(600);
	}
});

test("the side columns hide with the button and the keyboard, on the next page as well", async ({ page }) => {
	await page.goto(ROUTE);
	const toggle = page.getByRole("button", { name: "Hide the side columns" });
	const columns = page.locator(".pc-sidebar-slot > .pc-sidebar, .pc-toc");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(columns.filter({ visible: true })).toHaveCount(0);
	await page.goto("/layout/prose/");
	await expect(columns.filter({ visible: true })).toHaveCount(0);
	await page.goto("/layout/centered/");
	await expect(page.locator(".pc-toc")).toBeVisible();
	await page.goto(ROUTE);
	await page.keyboard.press("Control+Backslash");
	await expect(columns.filter({ visible: true })).toHaveCount(2);
});

test("a phone has neither", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await page.goto(ROUTE);
	await expect(page.locator(".pc-edge")).toBeHidden();
});

test("more contrast makes quiet text as strong as the rest", async ({ page }) => {
	await page.emulateMedia({ contrast: "more" });
	await page.goto(ROUTE);
	const colour = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).color);
	expect(await colour(".pc-lead")).toBe(await colour("main h1"));
});
