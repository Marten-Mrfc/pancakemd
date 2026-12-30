import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/interactive/try/"));

test("a value takes the place of the name in all code, and copies along", async ({ page }) => {
	const host = page.getByLabel(/^Address of the lamp/);
	await host.fill("10.0.0.7");
	await page.getByLabel(/^Name of the lamp/).fill("hall & <b>");
	const code = page.locator(".pc-code", { hasText: "await connect" });
	await expect(code).toContainText('connect("10.0.0.7", { name: "hall & <b>" })');
	await expect(code).toContainText("YOUR_HOSTNAME");
	await expect(page.getByLabel(/^The same address/)).toHaveValue("10.0.0.7");
	const command = page.getByRole("button", { name: "ping 10.0.0.7" });
	await command.click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("ping 10.0.0.7");
	await code.hover();
	await code.getByRole("button", { name: "Copy" }).click();
	await expect(code.locator("[data-copied]")).toBeAttached();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('connect("10.0.0.7"');
	await page.reload();
	await expect(command).toBeVisible();
	await page.getByRole("button", { name: "Clear" }).first().click();
	await expect(host).toBeFocused();
	await expect(code).toContainText('connect("YOUR_HOST", { name: "YOUR_NAME" })');
	expect(await page.evaluate(() => localStorage.getItem("pc-try"))).toBeNull();
});

test("a name that highlighting cuts in pieces is replaced once and comes back whole", async ({ page }) => {
	const code = page.locator(".pc-code", { hasText: "lantern pair" });
	const input = page.getByLabel(/^The number on the back/);
	await input.fill("A-12");
	await expect(code).toContainText("lantern pair A-12 --host YOUR_HOST");
	await input.fill("");
	await expect(code).toContainText("lantern pair <lamp-id> --host YOUR_HOST");
	await code.getByText("YOUR_HOST").click();
	await expect(page.getByLabel(/^Address of the lamp/)).toBeFocused();
});
