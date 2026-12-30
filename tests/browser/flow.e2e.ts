import { expect, test } from "../support/test";

test("moves change the state, by mouse and keyboard, and start over returns", async ({ page }) => {
	await page.goto("/interactive/flow/");
	const flow = page.locator("#bulb");
	const state = (name: string) => flow.getByRole("group", { name, exact: true });
	await expect(state("Off")).toBeVisible();
	const height = (await flow.boundingBox())?.height;
	await flow.getByRole("link", { name: "Press the button" }).click();
	await expect(state("Warming up")).toBeFocused();
	await expect(state("Off")).toBeHidden();
	await expect(flow.locator("[aria-current]")).toHaveText("Warming up");
	await expect(flow.locator("[data-next]")).toHaveText(["Off", "On"]);
	await page.keyboard.press("Tab");
	await page.keyboard.press("Enter");
	await expect(state("On")).toBeFocused();
	expect((await flow.boundingBox())?.height).toBe(height);
	expect(new URL(page.url()).hash).toBe("");
	await flow.getByRole("button", { name: "Start over" }).click();
	await expect(state("Off")).toBeFocused();
});

test("a link opens a state, and start picks the first one", async ({ page }) => {
	await page.goto("/interactive/flow/");
	await expect(page.getByRole("group", { name: "Half open" })).toBeVisible();
	await page.getByRole("link", { name: "the broken bulb" }).click();
	await expect(page.locator('[id="bulb=broken"]')).toBeVisible();
	await page.goto("/interactive/flow/#bulb=on");
	await expect(page.locator('[id="bulb=on"]')).toBeVisible();
});
