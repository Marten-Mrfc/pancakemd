import { expect, test } from "../support/test";

const ROUTE = "/interactive/wizard/";

test("walks to a result and back through the trail", async ({ page }) => {
	await page.goto(ROUTE);
	const wizard = page.locator("#which-lamp");
	const step = wizard.locator('[data-state="current"]');
	const height = async () => (await wizard.boundingBox())?.height;
	const before = await height();
	await expect(wizard.getByText("Question 1 of about 2")).toBeVisible();
	await wizard.getByRole("button", { name: "Yes" }).click();
	await expect(wizard.getByRole("group", { name: "Is there a power outlet nearby?" })).toBeFocused();
	await step.getByRole("button", { name: "No", exact: true }).click();
	await expect(wizard.getByText("Battery lamp")).toBeVisible();
	await expect(wizard.getByRole("button", { name: "Copy link" })).toBeVisible();
	expect(await height()).toBeCloseTo(before ?? 0, 1);
	await wizard.getByRole("button", { name: "Will it hang on a wall? Yes. Change this answer" }).click();
	await expect(step.getByRole("button", { name: "Yes", exact: true })).toBeFocused();
	await expect(wizard.getByRole("button", { name: "Back" })).toBeHidden();
});

test("works with the keyboard alone and does not scroll the page", async ({ page }) => {
	await page.goto(ROUTE);
	const wizard = page.locator("#which-lamp");
	const step = wizard.locator('[data-state="current"]');
	await wizard.getByRole("button", { name: "Yes" }).focus();
	const scroll = await page.evaluate(() => scrollY);
	await page.keyboard.press("Enter");
	await page.keyboard.press("ArrowUp");
	await expect(step.getByRole("button", { name: "No", exact: true })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(wizard.getByText("Wall lamp")).toBeVisible();
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Backspace");
	await expect(wizard.getByText("Will it hang on a wall?")).toBeVisible();
	expect(await page.evaluate(() => scrollY)).toBe(scroll);
});

test("opens a linked result and survives a link that no longer exists", async ({ page }) => {
	await page.goto(ROUTE);
	await page.getByRole("link", { name: "the battery lamp" }).click();
	const wizard = page.locator("#which-lamp");
	await expect(wizard.getByText("Battery lamp")).toBeVisible();
	await page.goto(`${ROUTE}#which-lamp=yes.maybe`);
	await expect(wizard.getByText("Is there a power outlet nearby?")).toBeVisible();
});

test("remembers the answers only with persist", async ({ page }) => {
	await page.goto(ROUTE);
	await page.locator("#which-lamp").getByRole("button", { name: "No", exact: true }).click();
	await page.locator("#wizard-1").getByRole("button", { name: "No", exact: true }).click();
	await page.reload();
	await expect(page.locator("#wizard-1").getByText("Is the small light on the plug green?")).toBeVisible();
	await expect(page.locator("#which-lamp").getByText("Will it hang on a wall?")).toBeVisible();
});
