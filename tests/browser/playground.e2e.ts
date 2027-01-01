import { expect, test } from "../support/test";

test.beforeEach(async ({ page }) => {
	await page.goto("/code/playground/");
});

test("shows what the code does, and does it again after a change", async ({ page }) => {
	const root = page.getByRole("group", { name: "A lamp" });
	const lamp = root.frameLocator("iframe").getByRole("button", { name: "Lamp" });
	await lamp.click();
	await expect(lamp).toHaveAttribute("aria-pressed", "true");
	await expect(lamp).toHaveCSS("background-color", "rgb(255, 215, 0)");

	await root.getByRole("tab", { name: "CSS" }).click();
	const style = root.getByRole("textbox", { name: "Change the CSS" });
	await style.fill((await style.inputValue()).replace("gold", "rgb(1, 2, 3)"));
	await expect(root.locator(".pc-tab:not([hidden]) .pc-line").filter({ hasText: "rgb(1, 2, 3)" })).toHaveCount(1);
	await expect(lamp).toHaveAttribute("aria-pressed", "false");
	await lamp.click();
	await expect(lamp).toHaveCSS("background-color", "rgb(1, 2, 3)");

	await root.getByRole("button", { name: "Reset" }).click();
	await expect(style).toHaveValue(/gold/);
	await expect(root.getByRole("button", { name: "Reset" })).toBeHidden();
});

test("the code cannot reach the site", async ({ page }) => {
	const root = page.locator(".pc-playground").nth(2);
	await root.scrollIntoViewIfNeeded();
	await root.getByRole("textbox").fill('try { console.log(parent.document.title) } catch (error) { console.log(error.name) }\ntry { localStorage.a = 1 } catch (error) { console.log(error.name) }');
	await expect(root.getByRole("log")).toHaveText("SecurityErrorSecurityError");
});

test("a script shows its messages and mistakes", async ({ page }) => {
	const root = page.locator(".pc-playground").nth(3);
	await root.scrollIntoViewIfNeeded();
	const log = root.getByRole("log");
	await expect(log).toContainText("</script> in a text");
	await expect(log).toContainText("[ 1, 2, 3 ] undefined Map");
	await expect(log.locator('[data-level="error"]')).toContainText("lamps is not defined");
});

test("Enter keeps the indent, Tab leaves, and what is typed stands over the letters", async ({ page }) => {
	const root = page.locator(".pc-playground").nth(2);
	await root.scrollIntoViewIfNeeded();
	const area = root.getByRole("textbox");
	await area.fill("if (true) {");
	await area.press("End");
	await area.press("Enter");
	await area.pressSequentially("console.log(2);");
	await expect(area).toHaveValue("if (true) {\n\tconsole.log(2);");
	await area.press("Control+z");
	await expect(area).not.toHaveValue(/log\(2\);$/);
	const sizes = await area.evaluate((element: HTMLTextAreaElement) => [element.scrollHeight - element.clientHeight, element.scrollWidth - element.clientWidth]);
	expect(Math.max(...sizes)).toBeLessThan(3);
	await area.press("Tab");
	await expect(area).not.toBeFocused();
});
