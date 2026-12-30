import { expect, test } from "../support/test";

test("a code block copies its source", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "interface Lamp" });
	await block.hover();
	await block.getByRole("button", { name: /copy/i }).click();
	await expect(block.locator("[data-copied]")).toBeAttached();
	const text = await page.evaluate(() => navigator.clipboard.readText());
	expect(text).toContain("interface Lamp {\n\tid: string;\n\tlevel: number;\n}\n\nexport function dim");
});

test("a command chip copies its command", async ({ page }) => {
	await page.goto("/blocks/keys-and-commands/");
	const chip = page.locator(".pc-cmd", { hasText: "lantern reload" });
	await chip.click();
	await expect(chip).toHaveAttribute("data-copied");
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("lantern reload");
});

test("an address that another tool wrote for a heading still finds it", async ({ page }) => {
	await page.goto("/blocks/keys-and-commands/");
	const id = await page.locator(".pc-content h2[id*='-']").last().getAttribute("id");
	await page.goto("about:blank");
	await page.goto(`/blocks/keys-and-commands/#${id?.replaceAll("-", "")}`);
	await expect(page).toHaveURL(new RegExp(`#${id}$`));
	await expect(page.locator(`#${id}`)).toBeInViewport();
});
