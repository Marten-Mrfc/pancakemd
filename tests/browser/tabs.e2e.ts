import { expect, test } from "../support/test";

test.beforeEach(({ page }) => page.goto("/blocks/tabs/"));

test("a click shows the matching panel", async ({ page }) => {
	const group = page.locator(".pc-tabs").first();
	await group.getByRole("tab", { name: "pnpm" }).click();
	await expect(group.getByRole("tab", { name: "pnpm" })).toHaveAttribute("aria-selected", "true");
	await expect(group.getByText("pnpm add lantern")).toBeVisible();
	await expect(group.locator(".pc-tab").first()).toBeHidden();
});

test("arrow keys, Home and End move between tabs", async ({ page }) => {
	const group = page.locator(".pc-tabs").first();
	const tab = (name: string) => group.getByRole("tab", { name, exact: true });
	await tab("npm").focus();
	for (const [key, name] of [["ArrowRight", "pnpm"], ["End", "Bun"], ["ArrowRight", "npm"], ["ArrowLeft", "Bun"], ["Home", "npm"]] as const) {
		await page.keyboard.press(key);
		await expect(tab(name)).toBeFocused();
		await expect(tab(name)).toHaveAttribute("aria-selected", "true");
	}
	await page.keyboard.press("Tab");
	await expect(group.getByRole("tabpanel", { name: "npm", exact: true })).toBeFocused();
});

test("a choice applies to groups with the same key and survives a reload", async ({ page }) => {
	const synced = page.locator('[data-pc-tabs="os"]');
	await synced.nth(1).getByRole("tab", { name: "Windows" }).click();
	await expect(synced.nth(0).getByText("Run the installer.")).toBeVisible();
	await page.reload({ waitUntil: "commit" });
	await expect(synced.nth(0).getByText("Run the installer.")).toBeVisible();
});

test("the clicked group stays in place when one above it changes height", async ({ page }) => {
	await page.evaluate(() => {
		const panel = document.querySelector<HTMLElement>('[data-pc-tabs="os"] .pc-tab:nth-child(3)');
		panel?.style.setProperty("height", "400px");
	});
	const second = page.locator('[data-pc-tabs="os"]').nth(1);
	const windows = second.getByRole("tab", { name: "Windows" });
	await windows.scrollIntoViewIfNeeded();
	const before = await second.boundingBox();
	await windows.click();
	const after = await second.boundingBox();
	expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
});

test("the address picks a tab", async ({ page }) => {
	await page.goto("/blocks/tabs/?os=macos");
	const synced = page.locator('[data-pc-tabs="os"]');
	await expect(synced.nth(1).getByText("Open it from Launchpad.")).toBeVisible();
	await synced.nth(1).getByRole("tab", { name: "Windows" }).click();
	expect(page.url()).toContain("os=windows");
});

test("a nested group changes on its own", async ({ page }) => {
	const outer = page.locator(".pc-tabs", { has: page.getByRole("tab", { name: "Server", exact: true }) }).first();
	await outer.getByRole("tab", { name: "Binary" }).click();
	await expect(outer.getByRole("tab", { name: "Server", exact: true })).toHaveAttribute("aria-selected", "true");
	await expect(outer.getByText("./lantern")).toBeVisible();
	await expect(outer.getByText("The server panel has its own tabs.")).toBeVisible();
});

test("a link opens the tab its target is in", async ({ page }) => {
	await page.getByRole("link", { name: "Jump to the hidden heading" }).click();
	await expect(page.getByRole("heading", { name: "Inside the second tab" })).toBeInViewport();
	await page.goto("about:blank");
	await page.goto("/blocks/tabs/#inside-the-second-tab");
	await expect(page.getByRole("heading", { name: "Inside the second tab" })).toBeInViewport();
});

for (const width of [390, 1360]) {
	test(`the first tab starts where the text starts at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		const lefts = await page.locator(".pc-tabs").first().evaluate((group) => {
			const left = (selector: string) => {
				const range = document.createRange();
				range.selectNodeContents(group.querySelector(selector) as Element);
				return range.getBoundingClientRect().left;
			};
			return [left("[role=tab]"), left("[role=tabpanel]")];
		});
		expect(Math.abs((lefts[0] ?? 0) - (lefts[1] ?? 99))).toBeLessThan(1);
	});
}
