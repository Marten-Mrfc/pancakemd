import { expect, test } from "../support/test";

const CARD = ".pc-peek:popover-open";
const DELAY = 700;

test.beforeEach(({ page }) => page.goto("/interactive/peek/"));

test("hovering a link shows what it leads to, and leaving closes it", async ({ page }) => {
	const link = page.locator(".pc-content").getByRole("link", { name: "a page" });
	await link.hover();
	await expect(page.locator(CARD)).toHaveText(/^Wizard/);
	await page.locator(CARD).hover();
	await page.waitForTimeout(300);
	await expect(page.locator(CARD)).toBeVisible();
	await page.mouse.move(0, 0);
	await expect(page.locator(".pc-peek")).toHaveCount(0);
	await link.hover();
	await expect(page.locator(CARD)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator(".pc-peek")).toHaveCount(0);
});

test("a link to a section shows that section, also on the same page", async ({ page }) => {
	// So low that the section stays below the screen when the browser scrolls to the link: a section in view has no card.
	await page.setViewportSize({ width: 1000, height: 300 });
	await page.getByRole("link", { name: "a section", exact: true }).hover();
	await expect(page.locator(".pc-peek-page")).toHaveText("Compare");
	await expect(page.locator(".pc-peek-title")).toHaveText("Options");
	await page.getByRole("link", { name: "a section further down" }).hover();
	await expect(page.locator(`${CARD} .pc-peek-title`)).toHaveText("Awkward cases");
	await expect(page.locator(CARD)).toHaveCount(1);
});

test("the keyboard opens it too, and Escape or the next link closes it", async ({ page }) => {
	const link = page.locator(".pc-content").getByRole("link", { name: "a section", exact: true });
	await page.locator(".pc-content").getByRole("link", { name: "a page" }).focus();
	await page.keyboard.press("Tab");
	await expect(link).toBeFocused();
	await expect(page.locator(CARD)).toContainText("Options");
	await page.keyboard.press("Escape");
	await expect(page.locator(".pc-peek")).toHaveCount(0);
	await expect(link).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(page.locator(CARD)).toHaveText(/^Wizard/);
});

test("nothing opens without something to show", async ({ page }) => {
	for (const name of ["the wizard", "another site", "a file", "this section"]) {
		await page.locator(".pc-content").getByRole("link", { name }).hover();
		await page.waitForTimeout(DELAY);
		await expect(page.locator(".pc-peek")).toHaveCount(0);
	}
	await page.route("**/interactive/wizard/", (route) => route.fulfill({ body: "", contentType: "text/html" }));
	const link = page.locator(".pc-content").getByRole("link", { name: "a page" });
	await link.focus();
	await page.waitForTimeout(DELAY);
	await expect(page.locator(".pc-peek")).toHaveCount(0);
	await link.hover();
	await page.waitForTimeout(DELAY);
	await expect(page.locator(".pc-peek")).toHaveCount(0);
});

test("a card closes when the reader goes on to a link that has nothing to show", async ({ page }) => {
	await page.setViewportSize({ width: 1000, height: 1000 });
	await page.getByRole("link", { name: "a section", exact: true }).hover();
	await expect(page.locator(CARD)).toBeVisible();
	await page.getByRole("link", { name: "a section further down" }).hover();
	await expect(page.locator(".pc-peek")).toHaveCount(0);
});
