import { expect, test } from "../support/test";

test("a combination lights up while the reader presses it", async ({ page }) => {
	await page.goto("/blocks/keys-and-commands/");
	const combination = page.locator('[data-pc-keys="control shift p"]');
	await page.keyboard.down("Control");
	await page.keyboard.down("Shift");
	await expect(combination).not.toHaveAttribute("data-pressed");
	await page.keyboard.down("P");
	await expect(combination).toHaveAttribute("data-pressed");
	await page.keyboard.up("P");
	await expect(combination).not.toHaveAttribute("data-pressed");
});

test("a command chip confirms without changing size", async ({ page }) => {
	await page.goto("/blocks/keys-and-commands/");
	const chip = page.getByRole("button", { name: "lantern reload" });
	const before = await chip.boundingBox();
	await chip.click();
	await expect(chip).toHaveAttribute("data-copied");
	expect((await chip.boundingBox())?.width).toBe(before?.width);
	await expect(page.getByRole("status").filter({ hasText: "Copied" })).toBeAttached();
});

test("copying works without the clipboard API", async ({ page }) => {
	await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
	await page.goto("/blocks/keys-and-commands/");
	const chip = page.getByRole("button", { name: "lantern reload" });
	await chip.click();
	await expect(chip).toHaveAttribute("data-copied");
});

test("steps can be ticked off and are remembered", async ({ page }) => {
	await page.goto("/blocks/steps/");
	const second = page.getByRole("button", { name: "Step 2 done" });
	await second.focus();
	await page.keyboard.press("Space");
	await expect(second).toHaveAttribute("aria-pressed", "true");
	await page.reload();
	await expect(second).toHaveAttribute("aria-pressed", "true");
});

test("a wide table can be reached with the keyboard, a narrow one is skipped", async ({ page }) => {
	await page.goto("/layout/prose/");
	await expect(page.locator(".pc-table").nth(1)).toHaveAttribute("tabindex", "0");
	await expect(page.locator(".pc-table").first()).not.toHaveAttribute("tabindex");
});

test("a card can be clicked anywhere, and its text can be selected", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/blocks/cards/");
	const card = page.locator(".pc-card").first();
	await card.getByText("A numbered procedure").click();
	await expect(page).toHaveURL(/blocks\/steps/);
	await page.waitForLoadState();
	await page.goto("/blocks/cards/");
	await card.click({ position: { x: 5, y: 5 } });
	await expect(page).toHaveURL(/blocks\/steps/);
	await page.waitForLoadState();
	await page.goto("/blocks/cards/");
	const text = await card.getByText("A numbered procedure").boundingBox();
	await page.mouse.move(text!.x + 2, text!.y + 8);
	await page.mouse.down();
	await page.mouse.move(text!.x + 90, text!.y + 8, { steps: 5 });
	await page.mouse.up();
	expect((await page.evaluate(() => getSelection()?.toString()))?.length).toBeGreaterThan(3);
	await expect(page).toHaveURL(/blocks\/cards/);
});

test("the file tree is one tab stop with arrow keys inside", async ({ page }) => {
	await page.goto("/blocks/files/");
	const tree = page.locator(".pc-files").first();
	await tree.locator("summary").first().focus();
	await page.keyboard.press("ArrowDown");
	await expect(tree.locator('[data-copy="lantern/lantern.toml"]')).toBeFocused();
	await page.keyboard.press("Enter");
	await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("lantern/lantern.toml");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowLeft");
	await expect(tree.getByText("hue.ts")).toBeHidden();
	await page.keyboard.press("ArrowDown");
	await expect(tree.locator("summary", { hasText: "rooms" })).toBeFocused();
	await page.keyboard.press("Tab");
	expect(await tree.evaluate((element) => element.contains(document.activeElement))).toBe(false);
});

test("the changelog filter shows one kind of change", async ({ page }) => {
	await page.goto("/blocks/changelog/");
	const breaking = page.getByRole("button", { name: "breaking" });
	await breaking.click();
	await expect(breaking).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".pc-update:visible")).toHaveCount(1);
	await page.evaluate(() => {
		location.hash = "2-2-1";
	});
	await expect(page.getByRole("heading", { name: "2.2.1" })).toBeInViewport();
	await breaking.click();
	await page.getByRole("button", { name: "All", exact: true }).click();
	await expect(page.locator(".pc-update:visible")).toHaveCount(4);
});

test("a table sorts numbers by value and returns to its own order", async ({ page }) => {
	await page.goto("/blocks/tables/");
	const table = page.locator("[data-pc-sortable]").first();
	const hours = table.getByRole("button", { name: "Hours" });
	const first = table.locator("tbody tr").first();
	await hours.click();
	await expect(first).toContainText("Kitchen");
	await hours.click();
	await expect(first).toContainText("Hall");
	await expect(table.locator('[aria-sort="descending"]')).toHaveText("Hours");
	await hours.click();
	await expect(first).toContainText("Porch");
});

test("a checklist is remembered, counted and cleared", async ({ page }) => {
	await page.goto("/blocks/checklist/");
	const list = page.locator(".pc-checklist").first();
	await list.getByText("The porch lamp is dimmed").click();
	await list.getByRole("checkbox", { name: /the panel/ }).check();
	await page.reload();
	await expect(list.locator(".pc-checklist-count")).toHaveText("2 of 3");
	await list.getByRole("checkbox").first().check();
	await expect(list).toHaveAttribute("data-complete");
	await list.getByRole("button", { name: "Clear" }).click();
	await expect(list.locator(".pc-checklist-count")).toHaveText("0 of 3");
});

test("a choice shows the text for that reader, on this page and in tabs on others", async ({ page }) => {
	await page.goto("/blocks/audience/");
	await expect(page.getByText("Open a terminal")).toBeVisible();
	await page.getByRole("radio", { name: "Windows" }).check();
	await expect(page.getByText("Right-click the installer")).toBeVisible();
	await expect(page.getByText("Open a terminal")).toBeHidden();
	await expect(page.getByText("Only for business")).toBeVisible();
	await page.goto("/blocks/tabs/");
	await expect(page.getByText("Run the installer.")).toBeVisible();
});

test("a decision table narrows down to one advice", async ({ page }) => {
	await page.goto("/blocks/decide/");
	const block = page.locator(".pc-decide").first();
	await block.getByRole("radio", { name: "no" }).click();
	await expect(block.getByRole("status")).toHaveText("3 of 4 rows fit");
	await block.getByRole("radio", { name: "no" }).focus();
	await page.keyboard.press("ArrowRight");
	await expect(block.getByRole("radio", { name: "yes" })).toBeChecked();
	await block.getByRole("radio", { name: "up to 10" }).check();
	await expect(block.getByRole("status")).toHaveText("Advice: Home");
	await expect(block.locator("tr[data-match]")).toHaveCount(1);
	await block.getByRole("button", { name: "Clear" }).click();
	await expect(block.locator("tr[data-out]")).toHaveCount(0);
});

test("sorted rows glide to their place, and turn back halfway", async ({ page }) => {
	await page.goto("/blocks/tables/");
	await page.addStyleTag({ content: ":root { --pc-normal: 60s; --pc-ease: linear; }" });
	const table = page.locator("[data-pc-sortable]").first();
	const rows = () =>
		table.locator("tbody tr").evaluateAll((list) =>
			list.map((row) => ({
				name: (row as HTMLTableRowElement).cells[0]?.textContent,
				top: Math.round(row.getBoundingClientRect().top),
			})),
		);
	const places = async () => Object.fromEntries((await rows()).map(({ name, top }) => [name, top]));
	const start = await places();
	await table.getByRole("button", { name: "Hours" }).click();
	expect((await rows())[0]?.name).toBe("Kitchen");
	const moving = await places();
	for (const [name, top] of Object.entries(start)) {
		expect(Math.abs((moving[name] ?? 0) - top)).toBeLessThan(5);
	}
	await table.locator("tbody").evaluate((body) => {
		for (const animation of body.getAnimations({ subtree: true })) {
			animation.pause();
			animation.currentTime = 30_000;
		}
	});
	const halfway = await places();
	expect(halfway).not.toEqual(moving);
	await table.getByRole("button", { name: "Hours" }).click();
	const turned = await places();
	for (const [name, top] of Object.entries(halfway)) {
		expect(Math.abs((turned[name] ?? 0) - top)).toBeLessThan(5);
	}
});

test("with reduced motion rows and changelog entries change at once", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/blocks/tables/");
	const table = page.locator("[data-pc-sortable]").first();
	await table.getByRole("button", { name: "Hours" }).click();
	expect(await table.locator("tbody").evaluate((body) => body.getAnimations({ subtree: true }).length)).toBe(0);
	await page.goto("/blocks/changelog/");
	await page.getByRole("button", { name: "breaking" }).click();
	expect(await page.locator(".pc-update:visible").evaluate((entry) => entry.getAnimations().length)).toBe(0);
});

for (const theme of ["light", "dark"]) {
	test(`the title and text of every aside can be read on its tint (${theme})`, async ({ page }) => {
		await page.goto("/blocks/aside/");
		await page.evaluate((theme) => (document.documentElement.dataset.pcTheme = theme), theme);
		const failures = await page.locator(".pc-aside").evaluateAll((asides) => {
			const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
			const luminance = (color: string) => {
				if (!canvas) {
					return 0;
				}
				canvas.fillStyle = color;
				canvas.fillRect(0, 0, 1, 1);
				const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
					const channel = value / 255;
					return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * r + 0.7152 * g + 0.0722 * b;
			};
			return asides.flatMap((aside) => {
				const style = getComputedStyle(aside);
				const [low = 0, high = 0] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
				const contrast = (high + 0.05) / (low + 0.05);
				return contrast < 4.5 ? [`${aside.className} is ${contrast.toFixed(2)}`] : [];
			});
		});
		expect(failures).toEqual([]);
	});
}
