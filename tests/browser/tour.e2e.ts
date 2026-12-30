import { expect, test } from "../support/test";

test("walks through the code with buttons, arrow keys and clicks on a line", async ({ page }) => {
	await page.goto("/interactive/tour/");
	const tour = page.getByRole("region", { name: "How a lamp connects" });
	const next = tour.getByRole("button", { name: "Next" });
	const back = tour.getByRole("button", { name: "Previous" });
	const marked = tour.locator(".pc-line[data-tour]");
	await expect(marked).toHaveCount(2);
	await expect(back).toBeDisabled();
	const height = (await tour.boundingBox())?.height;
	await next.click();
	await expect(marked).toHaveCount(3);
	await expect(tour.getByText("Stop early.")).toBeVisible();
	await expect(tour.getByText("Find it.")).toBeHidden();
	for (let i = 0; i < 3; i++) {
		await page.keyboard.press("ArrowRight");
	}
	await expect(marked.first()).toContainText("return {");
	await expect(marked.last()).toBeInViewport();
	await expect(next).toBeDisabled();
	await expect(back).toBeFocused();
	expect((await tour.boundingBox())?.height).toBe(height);
	await tour.getByText("await line.send({ level: 0 })").click();
	await expect(tour.getByText("Say hello.")).toBeVisible();
});
