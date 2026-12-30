import { expect, test } from "../support/test";

const ROUTE = "/blocks/keys-and-commands/";

test.describe("page actions", () => {
	test("copies the page as Markdown, with the mouse and the keyboard", async ({ page }) => {
		await page.goto(ROUTE);
		const button = page.getByRole("button", { name: "Copy page" });
		for (const press of [() => button.click(), () => button.press("Space")]) {
			await page.evaluate(() => navigator.clipboard.writeText(""));
			await press();
			await expect(button).toHaveAttribute("data-copied", "");
			expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^# /);
			await expect(button).not.toHaveAttribute("data-copied", "");
		}
		expect(new URL(page.url()).pathname).toBe(ROUTE);
	});

	test("the menu opens from the keyboard and gives the focus back", async ({ page }) => {
		await page.goto(ROUTE);
		const more = page.getByRole("button", { name: "More ways to use this page" });
		await more.press("Enter");
		await expect(page.getByRole("link", { name: "View as Markdown" })).toBeFocused();
		await page.keyboard.press("ArrowDown");
		const claude = page.getByRole("link", { name: "Open in ChatGPT" });
		await expect(claude).toBeFocused();
		const prompt = new URL((await claude.getAttribute("href")) ?? "").searchParams.get("q");
		expect(prompt).toContain(`https://kitchen-sink.example${ROUTE.slice(0, -1)}.md`);
		await page.keyboard.press("Escape");
		await expect(page.locator(".pc-actions-menu")).toBeHidden();
		await expect(more).toBeFocused();
	});

	test("the menu stays on a small screen", async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 700 });
		await page.goto(ROUTE);
		await page.getByRole("button", { name: "More ways to use this page" }).click();
		const box = await page.locator(".pc-actions-menu").boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
	});
});

test.describe("without scripts", () => {
	test.use({ javaScriptEnabled: false });

	test("the menu works and Copy page is a link", async ({ page }) => {
		await page.goto(ROUTE);
		await page.getByRole("button", { name: "More ways to use this page" }).click();
		await expect(page.getByRole("link", { name: "View as Markdown" })).toBeVisible();
		await expect(page.getByRole("link", { name: "Copy page" })).toHaveAttribute("href", /\.md$/);
	});
});
