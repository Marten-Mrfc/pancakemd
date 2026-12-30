import type { Page } from "@playwright/test";
import { DOCS_URL } from "../support/kitchen-sink";
import { expect, test } from "../support/test";

/** What the scan of every page cannot see. The number is the WCAG 2.2 criterion. */

const PHONE = { width: 390, height: 640 };

test("1.1.1 an answer in a quiz is marked in words, and only after the reader checked it", async ({ page }) => {
	await page.goto("/interactive/quiz/");
	const quiz = page.locator("#level");
	const answer = quiz.getByRole("radio", { name: "The lamp uses 40 watts" });
	await answer.check();
	await expect(answer).toHaveAccessibleName("The lamp uses 40 watts");
	await quiz.getByRole("button", { name: "Check" }).click();
	await expect(answer).toHaveAccessibleName("The lamp uses 40 watts Wrong");
	await quiz.getByText("Show the answer").click();
	await expect(quiz.locator(".pc-quiz-reasons").getByRole("img", { name: "Right" })).toHaveCount(1);
});

test("1.3.1 the first cell names its row in a comparison and in a table without a title there", async ({ page }) => {
	await page.goto("/blocks/tables/");
	const table = page.locator("[data-compare]").first();
	await expect(table.getByRole("rowheader", { name: "Schedules" })).toBeVisible();
	expect(await table.getByRole("rowheader").count()).toBe(await table.locator("tbody tr").count());
	await expect(table.getByRole("cell", { name: "Yes" }).first()).toBeVisible();
});

test("1.4.1 lines and bars in a chart differ in more than their colour, and so does the legend", async ({ page }) => {
	await page.goto("/interactive/chart/");
	const chart = page.locator(".pc-chart[data-type=line]").first();
	const dashes = (lines: string) => chart.locator(lines).evaluateAll((paths) => paths.map((path) => path.getAttribute("stroke-dasharray") ?? ""));
	const drawn = await dashes(".pc-chart-plot .pc-chart-line");
	expect(new Set(drawn).size).toBe(drawn.length);
	expect(await dashes(".pc-chart-legend .pc-chart-line")).toEqual(drawn);
	const bars = page.locator(".pc-chart[data-type=bar][data-single=false]").first();
	const patterns = await bars.locator(".pc-chart-legend .pc-chart-bar").evaluateAll((all) => all.map((bar) => getComputedStyle(bar).backgroundImage));
	expect(new Set(patterns).size).toBe(patterns.length);
});

for (const width of [320, 1000, 1280]) {
	test(`1.4.10 a long name of the site is never cut and never lies over the menu, ${width} wide`, async ({ page }) => {
		await page.setViewportSize({ width, height: 640 });
		await page.goto("/blocks/aside/");
		const brand = page.locator(".pc-header-start > .pc-brand");
		for (const name of ["Northlight handbook", "Documentation of the Municipal Street Lighting Department"]) {
			for (const spacing of ["normal", "0.12em"]) {
				await brand.evaluate(
					(link, { name, spacing }) => {
						link.toggleAttribute("data-long", name.length > 24);
						Object.assign((link as HTMLElement).style, { letterSpacing: spacing, lineHeight: spacing === "normal" ? "" : "1.5" });
						(link.querySelector("span") as HTMLElement).textContent = name;
					},
					{ name, spacing },
				);
				const faults = await brand.evaluate((link) => {
					const text = document.createRange();
					text.selectNodeContents(link);
					const box = text.getBoundingClientRect();
					const header = document.querySelector(".pc-header")?.getBoundingClientRect();
					const middle = box.y + box.height / 2;
					const ends = [box.left + 2, box.right - 2].map((x) => document.elementFromPoint(x, middle));
					return [
						...(header && (box.top < header.top || box.bottom > header.bottom) ? ["sticks out of the header"] : []),
						...(getComputedStyle(link.querySelector("span") as Element).overflow === "visible" ? [] : ["is cut"]),
						...(ends.every((hit) => hit && link.contains(hit)) ? [] : ["lies under something else"]),
						...(document.documentElement.scrollWidth > innerWidth ? ["makes the page too wide"] : []),
					];
				});
				expect(faults, `${name}, ${spacing}`).toEqual([]);
			}
		}
		await expect(page.getByRole("button", { name: "Search" })).toBeInViewport({ ratio: 1 });
	});
}

for (const colorScheme of ["light", "dark"] as const) {
	test(`1.4.11 all colours of a chart stand out from its panel, ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme });
		await page.goto("/interactive/chart/");
		const contrasts = await page.locator(".pc-chart:not([data-single])").first().evaluate((chart) => {
			const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
			const probe = chart.appendChild(document.createElement("i"));
			const luminance = (token: string) => {
				probe.style.color = `var(${token})`;
				canvas?.clearRect(0, 0, 1, 1);
				if (canvas) {
					canvas.fillStyle = getComputedStyle(probe).color;
				}
				canvas?.fillRect(0, 0, 1, 1);
				const [r = 0, g = 0, b = 0] = [...(canvas?.getImageData(0, 0, 1, 1).data ?? [])].map((value) => {
					const channel = value / 255;
					return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
				});
				return 0.2126 * r + 0.7152 * g + 0.0722 * b;
			};
			const paper = luminance("--pc-surface");
			return [1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
				const [low = 0, high = 0] = [luminance(`--pc-chart-${i}`), paper].sort((a, b) => a - b);
				return (high + 0.05) / (low + 0.05);
			});
		});
		expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(3);
	});
}

test("2.1.1 a part that scrolls has a stop for the keyboard with a name, and one that fits has none", async ({ page }) => {
	await page.setViewportSize(PHONE);
	await page.goto("/code/math/");
	const formula = page.getByRole("group", { name: "Formula, scrolls" }).first();
	await formula.focus();
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => formula.evaluate((box) => box.scrollLeft)).toBeGreaterThan(0);
	const fitting = await page.locator(".pc-math").evaluateAll((all) => all.filter((box) => box.scrollWidth <= box.clientWidth && box.hasAttribute("tabindex")).length);
	expect(fitting).toBe(0);
	await page.goto("/code/diagrams/");
	await expect(page.getByRole("group", { name: "Diagram, scrolls" }).first()).toHaveAttribute("tabindex", "0");
});

test("2.1.4 the key / for search can be turned off, and on again", async ({ page }) => {
	await page.goto("/blocks/aside/");
	const box = page.getByRole("dialog", { name: "Search" });
	const choose = async (action: string) => {
		await page.keyboard.press("Control+k");
		await page.getByRole("combobox", { name: "Search" }).fill(`>${action}`);
		await page.getByRole("option", { name: action }).click();
		await expect(box).toBeHidden();
	};
	await page.keyboard.press("/");
	await expect(box).toBeVisible();
	await page.keyboard.press("Escape");
	await choose("Turn off the / shortcut");
	await page.keyboard.press("/");
	await page.waitForTimeout(300);
	await expect(box).toBeHidden();
	await page.reload();
	const opener = page.locator(".pc-search-open");
	await expect(opener).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K");
	await page.keyboard.press("/");
	await page.waitForTimeout(300);
	await expect(box).toBeHidden();
	await choose("Turn on the / shortcut");
	await expect(opener).toHaveAttribute("aria-keyshortcuts", "Control+K Meta+K /");
	await page.keyboard.press("/");
	await expect(box).toBeVisible();
});

test("2.4.3 Tab stays with what is in the search box, and does not stop at the list", async ({ page }) => {
	await page.goto("/blocks/aside/");
	await page.locator(".pc-search-open").click();
	await page.getByRole("combobox", { name: "Search" }).fill("lamp");
	await expect(page.locator(".pc-search-preview a").first()).toBeVisible();
	for (let i = 0; i < 16; i++) {
		await page.keyboard.press("Tab");
		expect(await page.evaluate(() => document.activeElement?.matches(".pc-search-list, .pc-search-preview, .pc-search-preview *"))).toBe(false);
	}
});

test("2.4.6 the bar with the table of contents says what it is, and closes when the focus leaves it", async ({ page }) => {
	await page.setViewportSize(PHONE);
	await page.goto("/blocks/aside/");
	const bar = page.locator(".pc-toc-toggle");
	await expect(bar).toHaveAccessibleName("On this page");
	await page.locator("#awkward-cases").scrollIntoViewIfNeeded();
	await page.mouse.wheel(0, 400);
	await expect(bar).toHaveAccessibleName(/^On this page: ./);
	await bar.press("Enter");
	await expect(bar).toHaveAttribute("aria-expanded", "true");
	await page.keyboard.press("Shift+Tab");
	await expect(bar).toHaveAttribute("aria-expanded", "false");
});

test("2.4.11 nothing invisible lies over the text on a phone", async ({ page }) => {
	await page.setViewportSize(PHONE);
	await page.goto("/layout/long-page/");
	await page.mouse.wheel(0, 900);
	await expect(page.locator(".pc-toc-top")).toBeHidden();
});

test("2.4.11 a button on the covered side of a comparison comes into view when it gets the focus", async ({ page }) => {
	await page.goto("/interactive/compare/");
	const blocks = page.locator(".pc-compare[data-kind=blocks]").first();
	const copies = blocks.getByRole("button", { name: "Copy code" });
	await blocks.getByRole("slider").focus();
	for (const copy of await copies.all()) {
		await copy.focus();
		await expect.poll(() => isOnTop(copy)).toBe(true);
	}
});

test("2.5.8 a title that is a link has a large enough button beside it to sort by", async ({ page }) => {
	await page.goto("/blocks/tables/");
	const box = await page.getByRole("button", { name: "Sort by Link" }).boundingBox();
	expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(24);
});

test("3.3.1 the request window names every field that is not filled in, at the field", async ({ page }) => {
	await page.goto("/lamp-api/lamps/get-lamp/");
	await page.getByRole("button", { name: "Test request" }).click();
	const field = page.getByRole("dialog").getByRole("textbox", { name: "lampId" });
	await field.fill("");
	await page.getByRole("button", { name: "Send" }).click();
	await expect(field).toBeFocused();
	await expect(field).toHaveAccessibleDescription("Fill this in");
	await field.fill("lamp_1");
	await expect(field).not.toHaveAttribute("aria-invalid");
	await expect(field).toHaveAccessibleDescription("");
});

test("3.3.2 the request window says how to write a list", async ({ page }) => {
	await page.goto("/lamp-api/lamps/list-lamps/");
	await page.getByRole("button", { name: "Test request" }).click();
	await expect(page.getByRole("dialog").getByText("Separate values with a comma").first()).toBeVisible();
	await expect(page.getByRole("dialog").getByRole("textbox", { name: "room" })).toHaveAccessibleDescription("Separate values with a comma");
});

test("4.1.2 a window that opens is named first, and what is chosen in it after that", async ({ page }) => {
	await page.goto("/lamp-api/lamps/get-lamp/");
	await page.getByRole("button", { name: "Test request" }).press("Enter");
	await expect(page.getByRole("dialog", { name: "Test request: Get a lamp" }).getByRole("heading", { name: "Test request: Get a lamp" })).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("combobox", { name: "Server" })).toBeFocused();
	await page.keyboard.press("Escape");
	await page.locator(".pc-search-open").press("Enter");
	const input = page.getByRole("combobox", { name: "Search" });
	await expect(input).toBeFocused();
	expect(await input.getAttribute("aria-activedescendant")).toBeNull();
	await expect(page.locator(".pc-search-list [aria-selected=true]")).toHaveCount(1);
	await expect(input).toHaveAttribute("aria-activedescendant", /./);
});

test("4.1.3 a window that is open says that something was copied", async ({ page }) => {
	await page.goto("/lamp-api/lamps/list-lamps/");
	await page.getByRole("button", { name: "Test request" }).click();
	await page.getByRole("button", { name: "Copy as curl" }).click();
	await expect(page.locator("dialog[open] > [role=status]")).toHaveText("Copied");
	await expect(page.locator("body > [role=status]")).toHaveText("");
});

test("4.1.3 a checklist says how far it is, after a change only", async ({ page }) => {
	await page.goto("/blocks/checklist/");
	const spoken = page.locator("body > [role=status]");
	await expect(page.getByText("1 of 4")).toBeVisible();
	expect(await page.locator("main [role=status]:not(:empty)").count()).toBe(0);
	await expect(spoken).toHaveText("");
	const list = page.getByRole("group", { name: "Before you leave the house" });
	await list.getByRole("checkbox").first().check();
	await expect(spoken).toHaveText("1 of 3");
});

test("high contrast mode keeps the current section, the bars of a chart and the words that were found", async ({ page }) => {
	await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
	await page.goto("/interactive/chart/");
	const colour = (selector: string, pseudo = "") =>
		page.locator(selector).first().evaluate((element, name) => getComputedStyle(element, name).backgroundColor, pseudo);
	const paper = await page.evaluate(() => {
		const sheet = document.body.appendChild(document.createElement("i"));
		sheet.style.background = "Canvas";
		return getComputedStyle(sheet).backgroundColor;
	});
	expect(await colour(".pc-header .pc-categories a[aria-current]", "::after")).not.toBe(paper);
	expect(await colour(".pc-chart-row .pc-chart-bar")).not.toBe(paper);
	await page.locator(".pc-search-open").click();
	await page.getByRole("combobox", { name: "Search" }).fill("lamp");
	const mark = page.locator(".pc-search-mark").first();
	await expect(mark).toBeVisible();
	expect(await mark.evaluate((element) => getComputedStyle(element).color)).not.toBe(paper);
});

function isOnTop(copy: ReturnType<Page["getByRole"]>): Promise<boolean> {
	return copy.evaluate((button) => {
		const box = button.getBoundingClientRect();
		return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
	});
}
