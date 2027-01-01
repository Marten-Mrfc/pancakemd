import { expect, test } from "../support/test";

const ROUTE = "/blocks/errors/";

test("a pasted message finds its code, also with other names in it", async ({ page }) => {
	await page.goto(ROUTE);
	const field = page.getByRole("searchbox", { name: "Paste a message or type a code" });
	const list = page.locator(".pc-errors").first();
	const shown = list.locator(".pc-error:visible");
	const count = list.getByRole("status");
	await expect(count).toHaveText("6 errors");
	await field.fill("ERROR: lamp 'porch' does not answer after 3 tries");
	await expect(shown).toHaveCount(1);
	await expect(page.getByText("It has no power")).toBeVisible();
	await field.fill("error e2002 at line 3");
	await expect(shown).toContainText("The time is not a time");
	await field.fill("lamp");
	await expect(shown).toHaveCount(3);
	await field.fill("nothing like it");
	await expect(count).toHaveText('No error here fits "nothing like it"');
	await field.press("Escape");
	await expect(shown).toHaveCount(6);
});

test("the address of a code opens it, whatever the capitals, and also when the field hides it", async ({ page }) => {
	await page.goto(`${ROUTE}#e1043`);
	await expect(page.getByText("Lantern needs version 2")).toBeInViewport();
	await page.getByRole("searchbox", { name: "Paste a message" }).fill("E1042");
	await expect(page.locator('[data-code="E2001"]')).toBeHidden();
	await page.evaluate(() => (location.hash = "E2001"));
	await expect(page.getByText("There is a mistake in the file.")).toBeInViewport();
});

test.describe("without scripts", () => {
	test.use({ javaScriptEnabled: false });
	test("every code opens with a click", async ({ page }) => {
		await page.goto(ROUTE);
		await page.locator("summary", { hasText: "Two lamps have the same name" }).click();
		await expect(page.getByText("Give one of them another name")).toBeVisible();
	});
});
