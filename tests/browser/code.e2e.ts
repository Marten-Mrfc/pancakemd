import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../support/test";

const OPEN = '[role="tabpanel"]:not([hidden])';

async function copied(page: Page, block: Locator): Promise<string> {
	await block.hover();
	const button = block.locator(".pc-copy:not(.pc-wrap)");
	// Firefox refuses to read while the copy is still being made.
	await expect(button).not.toHaveAttribute("data-copied");
	await button.click();
	await expect(button).toHaveAttribute("data-copied");
	return page.evaluate(() => navigator.clipboard.readText());
}

test("copying a diff leaves out what was removed", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "fade" });
	expect(await copied(page, block)).toBe('export const defaults = {\n  level: 60,\n  fade: "2s",\n};');
});

test("copying a session takes the commands only", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "Added porch" });
	expect(await copied(page, block)).toBe("lantern add porch \\\n    --level 60\nlantern status");
});

test("copying folded code takes all of it", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "schedule.json" });
	const text = await copied(page, block);
	expect(JSON.parse(text).days.friday).toEqual(["18:00", "01:00"]);
});

test("selecting code by hand gives clean lines", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "fn main" });
	const text = await block.locator("pre").evaluate((pre) => {
		getSelection()?.selectAllChildren(pre);
		return getSelection()?.toString();
	});
	expect(text?.trimEnd()).toBe('fn main() {\n    let lamp = Lamp::new("porch");\n    println!("{lamp:?}");\n}');
});

test("folded lines open with the keyboard", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const fold = page.locator(".pc-fold").first();
	await expect(fold.getByText("monday")).toBeHidden();
	await fold.locator("summary").press("Enter");
	await expect(fold.getByText("monday")).toBeVisible();
});

test("a log can be filtered by level", async ({ page }) => {
	await page.goto("/code/logs/");
	const log = page.locator(".pc-log").first();
	const warnings = log.getByRole("button", { name: "1 warning" });
	await warnings.click();
	await expect(log.getByText("Loading 3 lamps")).toBeHidden();
	await expect(log.getByText("No power")).toBeHidden();
	await expect(log.getByText("has no schedule")).toBeVisible();
	await log.getByRole("button", { name: "Go to error" }).click();
	await expect(log.getByText("No power")).toBeVisible();
	await warnings.click();
	await log.getByRole("button", { name: "1 error" }).click();
	await expect(log.getByText("Loading 3 lamps")).toBeVisible();
});

test("the lines that stay glide up when a log is filtered", async ({ page }) => {
	await page.goto("/code/logs/");
	const log = page.locator(".pc-log").first();
	await page.addStyleTag({ content: ":root { --pc-normal: 1s; }" });
	const warning = log.locator('.pc-line[data-level="warn"]').first();
	const moving = () => warning.evaluate((line) => line.getAnimations().map((animation) => animation.id));
	await log.getByRole("button", { name: "1 warning" }).evaluate((button: HTMLElement) => button.click());
	expect(await moving()).toEqual(["pc-glide"]);
	await expect.poll(moving).toEqual([]);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await log.getByRole("button", { name: "1 warning" }).evaluate((button: HTMLElement) => button.click());
	expect(await moving()).toEqual([]);
});

test("code groups follow each other and remember", async ({ page }) => {
	await page.goto("/code/code-groups/");
	const groups = page.locator('.pc-code-group[data-pc-tabs="package-manager"]');
	await groups.first().getByRole("tab", { name: "npm", exact: true }).focus();
	await page.keyboard.press("End");
	await expect(groups.first().getByRole("tab", { name: "bun" })).toBeFocused();
	await expect(groups.first().locator(OPEN)).toContainText("bun add -D lantern");
	await expect(groups.nth(1).locator(OPEN)).toContainText("bun create lantern");
	await page.reload();
	await expect(groups.first().locator(OPEN)).toContainText("bun add -D lantern");
	expect(await copied(page, groups.first().locator(OPEN))).toBe("bun add -D lantern");
});

test("a number in the code leads to its note", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "motion" }).first();
	const note = page.getByRole("listitem").filter({ hasText: "once per visit" });
	const number = block.getByRole("button", { name: "Note 2" });
	await number.focus();
	await expect(note).toHaveAttribute("data-noted");
	await page.keyboard.press("Enter");
	await expect(note).toBeFocused();
	expect(await copied(page, block)).not.toMatch(/\(\d\)|\/\//);
});

test("marks stay visible in high contrast mode", async ({ page }) => {
	await page.emulateMedia({ forcedColors: "active" });
	await page.goto("/code/logs/");
	const styles = (selector: string) =>
		page.locator(selector).first().evaluate((element) => {
			const { boxShadow, color, backgroundColor } = getComputedStyle(element);
			return { boxShadow, color, backgroundColor };
		});
	expect((await styles(".pc-line[data-mark]")).boxShadow).not.toBe("none");
	expect((await styles('.pc-line[data-level="error"]')).boxShadow).not.toBe("none");
	expect((await styles(".pc-line mark *")).color).not.toBe((await styles(".pc-line mark")).backgroundColor);
});

test("the language stays off the code in a right-to-left page", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	await page.evaluate(() => {
		document.documentElement.dir = "rtl";
	});
	const block = page.locator(".pc-code:has([data-language])").first();
	const frame = await block.boundingBox();
	const tools = await block.locator(".pc-code-tools").boundingBox();
	expect(tools?.x).toBeGreaterThan((frame?.x ?? 0) + (frame?.width ?? 0) / 2);
});

test("the words two versions share move to their new place", async ({ page }) => {
	await page.goto("/code/code-groups/");
	await page.addStyleTag({ content: ":root { --pc-normal: 1s; }" });
	const group = page.locator("[data-pc-morph]");
	const code = group.locator(".pc-tab:not([hidden]) .pc-pre");
	const source = await group.locator(".pc-tab").nth(1).locator(".pc-pre").textContent();
	/** Read in the page at the start of the movement, because it can be over before a busy computer asks for it. */
	const start = await group.evaluateHandle((element) => {
		const moving = new Promise<(string | undefined)[]>((resolve) => {
			const observer = new MutationObserver(() => {
				observer.disconnect();
				resolve(
					element.getAnimations({ subtree: true }).flatMap((animation) => {
						const effect = animation.effect as KeyframeEffect;
						return "transform" in (effect.getKeyframes()[0] ?? {}) && !effect.pseudoElement ? [effect.target?.textContent.trim()] : [];
					}),
				);
			});
			observer.observe(element, { attributes: true, attributeFilter: ["data-moving"] });
		});
		return { moving };
	});
	await group.getByRole("tab", { name: "With a schedule" }).click();
	const moving = await start.evaluate(({ moving }) => moving);
	expect(moving).toContain("60");
	expect(moving).not.toContain("schedule");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowLeft");
	await expect(group).not.toHaveAttribute("data-moving");
	expect(await code.textContent()).toBe(source);

	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.keyboard.press("ArrowRight");
	await expect(group.getByRole("tab", { name: "For every lamp" })).toHaveAttribute("aria-selected", "true");
	await expect(group).not.toHaveAttribute("data-moving");
});

test("line numbers leave the tabs of the code alone", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const lines = page.locator(".pc-pre[data-numbers]", { hasText: "function dim" }).locator(".pc-line");
	const indents = await lines.evaluateAll((all) =>
		all.slice(0, 3).map((line) => {
			const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
			while (text.nextNode() && !text.currentNode.textContent?.trim());
			const range = document.createRange();
			const start = text.currentNode.textContent?.search(/\S/) ?? 0;
			range.setStart(text.currentNode, start);
			range.setEnd(text.currentNode, start + 1);
			const { left, width } = range.getBoundingClientRect();
			return left / width;
		}),
	);
	const [first = 0, second = 0, third = 0] = indents;
	expect(Math.round(second - first)).toBe(4);
	expect((third - first) / (second - first)).toBeCloseTo(2, 1);
});

test("a button wraps the lines that do not fit", async ({ page }) => {
	await page.goto("/code/code-blocks/");
	const block = page.locator(".pc-code", { hasText: "lantern schedule create" }).first();
	const pre = block.locator(".pc-pre");
	const overflow = () => pre.evaluate((element) => element.scrollWidth - element.clientWidth);
	expect(await overflow()).toBeGreaterThan(0);
	const source = await copied(page, block);
	const button = block.getByRole("button", { name: "Wrap long lines" });
	await button.focus();
	await page.keyboard.press("Enter");
	await expect(button).toHaveAttribute("aria-pressed", "true");
	expect(await overflow()).toBe(0);
	expect(await copied(page, block)).toBe(source);
	await button.click();
	expect(await overflow()).toBeGreaterThan(0);
	await expect(page.locator(".pc-code", { hasText: "function dim(lamp: Lamp)" }).getByRole("button", { name: "Wrap long lines" })).toHaveCount(0);
});
