import { expect, test } from "../support/test";

test("a diagram opens large, and closing it goes back to the button", async ({ page }) => {
	await page.goto("/code/diagrams/");
	const diagram = page.getByRole("figure", { name: "Diagram: From movement to light" });
	const open = diagram.getByRole("button", { name: "Enlarge the diagram" });
	await open.focus();
	await page.keyboard.press("Enter");
	const dialog = page.getByRole("dialog");
	const [small, large] = [await diagram.locator(".pc-diagram-canvas > svg").boundingBox(), await dialog.locator("> svg").boundingBox()];
	expect(large?.width).toBeGreaterThan(small?.width ?? 0);
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(open).toBeFocused();
});
