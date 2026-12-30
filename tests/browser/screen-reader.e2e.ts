import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";

/** The region for messages. A screen reader only follows it when it was on the page before the first message. */
const messages = (page: Page) => page.locator("body > [role=status]");

test("a log says how many lines are left, and which error it went to", async ({ page }) => {
	await page.goto("/code/logs/");
	const log = page.locator(".pc-log").first();
	await expect(messages(page)).toHaveText("");
	await log.getByRole("button", { name: "1 warning" }).click();
	await expect(messages(page)).toHaveText("1 of 6 entries");
	await log.getByRole("button", { name: "1 warning" }).click();
	await expect(messages(page)).toHaveText("6 of 6 entries");
	await log.getByRole("button", { name: "Go to error" }).click();
	await expect(messages(page)).toContainText("Could not switch on lamp");
});

test("a changelog says how many entries are left", async ({ page }) => {
	await page.goto("/blocks/changelog/");
	const filter = page.getByRole("group", { name: "Show changes" });
	await expect(messages(page)).toHaveText("");
	await filter.getByRole("button", { name: "breaking" }).click();
	await expect(messages(page)).toHaveText(/^1 of \d+ entries$/);
});

test("a wizard keeps the old question a moment, so that the new one is read", async ({ page }) => {
	await page.goto("/interactive/wizard/");
	const wizard = page.locator("#which-lamp");
	const old = wizard.locator('.pc-wizard-step[data-path=""]');
	const answer = old.getByRole("button", { name: "No" });
	const atOnce = await answer.evaluate((button) => {
		(button as HTMLElement).click();
		const step = button.closest<HTMLElement>(".pc-wizard-step");
		return { visibility: step && getComputedStyle(step).visibility, opacity: step && getComputedStyle(step).opacity };
	});
	expect(atOnce).toEqual({ visibility: "visible", opacity: "0" });
	await expect(old).toBeHidden();
	await expect(old).toHaveAttribute("inert");
	const result = wizard.getByRole("group", { name: "Result" });
	await expect(result).toBeFocused();
	await expect(result).toHaveAccessibleDescription(/lamp/i);
});

test("every group of tabs has a name", async ({ page }) => {
	await page.goto("/blocks/tabs/");
	for (const list of await page.getByRole("tablist").all()) {
		await expect(list).toHaveAccessibleName(/\S/);
	}
});

test("a move in a state flow and a step of a code tour are read as separate words", async ({ page }) => {
	await page.goto("/interactive/flow/");
	await expect(page.locator("#bulb").getByRole("link", { name: /^Press the button ?, Warming up$/ })).toBeVisible();
	await page.goto("/interactive/tour/");
	await page.getByRole("region", { name: "How a lamp connects" }).getByRole("button", { name: "Next" }).click();
	await expect(messages(page)).toHaveText(/^Step 2 of \d+\. Lines? [\d to]+\. /);
});
