import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/interactive/quiz/"));

test("one right answer: explains a mistake, and a new choice clears it", async ({ page }) => {
	const quiz = page.locator("#level");
	const check = quiz.getByRole("button", { name: "Check" });
	const result = quiz.getByRole("status");
	const reasons = quiz.locator(".pc-quiz-choice .pc-quiz-why");
	await check.click();
	await expect(result).toHaveText("Choose an answer first.");
	await quiz.getByRole("radio", { name: "The lamp uses 40 watts" }).focus();
	await page.keyboard.press("Space");
	await page.keyboard.press("Enter");
	await expect(result).toHaveText("Not quite. Try again.");
	await expect(reasons).toHaveText("The level is a share of the maximum, not a number of watts.");
	await page.keyboard.press("ArrowDown");
	await expect(result).toBeEmpty();
	await expect(reasons).toHaveCount(0);
	await page.keyboard.press("Enter");
	await expect(result).toHaveText("That's right.");
});

test("several right answers: says how many are missing", async ({ page }) => {
	const quiz = page.getByRole("group", { name: "Which of these turn the lamp off?" });
	const form = page.locator("form", { has: quiz });
	await quiz.getByRole("checkbox", { name: "Press the button" }).check();
	await form.getByRole("button", { name: "Check" }).click();
	await expect(form.getByRole("status")).toHaveText("Right so far. 2 answers are missing.");
	await quiz.getByRole("checkbox", { name: "Set the level to" }).check();
	await quiz.getByRole("checkbox", { name: "Pull the plug" }).check();
	await form.getByRole("button", { name: "Check" }).click();
	await expect(form.getByRole("status")).toHaveText("That's right.");
	await form.getByText("Show the answer").click();
	await expect(form.getByRole("link", { name: "the wizard" })).toBeVisible();
});
