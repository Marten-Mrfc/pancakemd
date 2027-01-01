import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../support/test";

async function search(page: Page, text: string) {
	await page.keyboard.press("Control+k");
	const dialog = page.getByRole("dialog", { name: "Search" });
	await expect(dialog).toBeVisible();
	await page.keyboard.type(text);
	return dialog;
}

test("finds a page and opens it with the keyboard only", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "details flicker");
	await expect(dialog.getByRole("option", { selected: true })).toContainText("Details");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/blocks\/details\//);
	await expect(dialog).toBeHidden();
});

test("an address with ?search= opens the box with those words, and then is an ordinary address", async ({ page }) => {
	await page.goto("/?search=quiz+question");
	await expect(page.getByRole("dialog", { name: "Search" }).getByRole("combobox")).toHaveValue("quiz question");
	await expect(page.locator(".pc-search [role=option]").first()).toBeVisible();
	expect(new URL(page.url()).search).toBe("");
});

test("Enter right after typing opens what was typed", async ({ page }) => {
	await page.goto("/");
	await search(page, "details flicker");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/blocks\/details\//);
});

test("what is typed while the box is still loading is not lost, and nothing shows without styles", async ({ page }) => {
	const styles = Promise.withResolvers<void>();
	const asked = page.waitForRequest("**/SearchBox.css");
	await page.route("**/SearchBox.css", async (route) => {
		await styles.promise;
		await route.continue();
	});
	await page.goto("/");
	await page.keyboard.press("Control+k");
	await page.keyboard.type("details fl");
	const dialog = page.getByRole("dialog", { name: "Search" });
	await asked;
	await expect(dialog).toBeHidden();
	styles.resolve();
	await expect(dialog).toBeVisible();
	await expect(dialog.locator(".pc-search-box")).toHaveCSS("display", "flex");
	await page.keyboard.type("icker");
	await expect(dialog.getByRole("combobox")).toHaveValue("details flicker");
	await expect(dialog.getByRole("option", { selected: true })).toContainText("Details");
});

test("a page does not load the styles of the search box", async ({ page }) => {
	const loaded: string[] = [];
	page.on("request", (request) => loaded.push(request.url()));
	await page.goto("/", { waitUntil: "networkidle" });
	expect(loaded.filter((url) => url.endsWith("SearchBox.css"))).toEqual([]);
	await page.keyboard.press("Control+k");
	await expect(page.getByRole("dialog", { name: "Search" })).toBeVisible();
	expect(loaded.filter((url) => url.endsWith("SearchBox.css"))).toHaveLength(1);
});

test("focus stays in the box while the arrows move the selection", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "lamp");
	const input = dialog.getByRole("combobox");
	const options = dialog.getByRole("option");
	await expect(dialog.locator(".pc-search-mark").first()).toBeVisible();
	const start = await options.evaluateAll((all) => all.findIndex((option) => option.getAttribute("aria-selected") === "true"));
	await page.keyboard.press("ArrowDown");
	await expect(input).toBeFocused();
	const next = options.nth(start + 1);
	await expect(next).toHaveAttribute("aria-selected", "true");
	await expect(input).toHaveAttribute("aria-activedescendant", (await next.getAttribute("id")) ?? "");
	await page.keyboard.press("ArrowUp");
	await expect(options.nth(start)).toHaveAttribute("aria-selected", "true");
});

test("an arrow pressed before the results arrive moves through those results", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "lamp");
	await page.keyboard.press("ArrowDown");
	await expect(dialog.locator(".pc-search-mark").first()).toBeVisible();
	await page.waitForTimeout(150);
	const chosen = await dialog.getByRole("option").evaluateAll((all) => all.findIndex((option) => option.ariaSelected === "true"));
	await page.keyboard.press("Escape");
	await page.keyboard.press("Control+k");
	await page.waitForTimeout(150);
	const best = await dialog.getByRole("option").evaluateAll((all) => all.findIndex((option) => option.ariaSelected === "true"));
	expect(chosen).toBe(best + 1);
});

test("an arrow pressed before the script of the box is there still counts", async ({ page }) => {
	const script = Promise.withResolvers<void>();
	await page.route("**/search-box*", async (route) => {
		await script.promise;
		await route.continue();
	});
	await page.goto("/");
	const dialog = await search(page, "lamp");
	await page.keyboard.press("ArrowDown");
	script.resolve();
	await expect(dialog.getByRole("option").first()).toBeVisible();
	await expect(dialog.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
});

test("Ctrl+Enter opens a new tab and keeps the results", async ({ page, context }) => {
	await page.goto("/");
	const dialog = await search(page, "details flicker");
	await expect(dialog.getByRole("option").first()).toBeVisible();
	const opened = context.waitForEvent("page");
	await page.keyboard.press("Control+Enter");
	expect((await opened).url()).toContain("/blocks/details/");
	await expect(dialog).toBeVisible();
});

test("Escape closes the dialog and returns focus", async ({ page }) => {
	await page.goto("/");
	const open = page.getByRole("button", { name: /search/i }).first();
	await open.focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(open).toBeFocused();
});

test("a typing error is replaced and said out loud", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "details flikcer");
	await expect(dialog.getByRole("status")).toHaveText("Showing results for “details flicker”.");
	await expect(dialog.getByRole("option").first()).toContainText("Details");
});

test("an unknown word says so", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "xqzwvkj");
	await expect(dialog.getByRole("status")).toHaveText("Nothing found for “xqzwvkj”.");
});

test("a result shows its section, and marks the words after opening", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "details flicker");
	await expect(dialog.locator(".pc-search-preview")).toContainText("Why does the lamp flicker?");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/blocks\/details\//);
	await expect.poll(() => page.evaluate(() => CSS.highlights.get("pc-search-arrival")?.size ?? 0)).toBeGreaterThan(0);
});

test("results can be limited to one part of the site, by keyboard", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "lamp");
	const parts = dialog.getByRole("group", { name: "Show results from" });
	await expect(parts.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
	const part = parts.getByRole("button", { name: /^Code/ });
	await part.focus();
	await page.keyboard.press("Enter");
	await expect(part).toHaveAttribute("aria-pressed", "true");
	await expect(part).toBeFocused();
	await expect(dialog.locator(".pc-search-trail").first()).toHaveText(/^Code/);
	expect(new Set(await dialog.locator(".pc-search-trail").evaluateAll((all) => all.map((trail) => trail.textContent?.split(" › ")[0])))).toEqual(new Set(["Code"]));
	await page.keyboard.press("ArrowDown");
	await expect(dialog.getByRole("combobox")).toBeFocused();
});

test("more pages are shown on request, from the same place in the list", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "lamp");
	const pages = dialog.locator(".pc-search-group:has(.pc-search-trail)");
	const more = dialog.getByRole("option", { name: /Show \d+ more pages/ });
	await expect(more).toBeVisible();
	const before = await pages.count();
	const places = () => dialog.getByRole("option").evaluateAll((all) => all.map((option) => `${option.ariaSelected} ${option.textContent}`));
	const at = (await places()).findIndex((text) => /Show \d+ more/.test(text));
	while (!(await more.getAttribute("aria-selected"))?.includes("true")) {
		await page.keyboard.press("ArrowDown");
	}
	await page.keyboard.press("Enter");
	await expect.poll(() => pages.count()).toBeGreaterThan(before);
	expect((await places()).findIndex((text) => text.startsWith("true"))).toBe(at);
});

test("an option is a result with its own preview", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "offset sunset");
	const selected = dialog.getByRole("option", { selected: true });
	await expect(selected).toContainText(/at|offset|schedule/);
	await expect(dialog.locator(".pc-search-preview .pc-field").first()).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/fields\/#.+/);
});

test("an opened page is listed under recent pages", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "details flicker");
	await expect(dialog.getByRole("option").first()).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/blocks\/details\//);
	await page.waitForLoadState();
	await page.goto("/");
	await page.keyboard.press("Control+k");
	await expect(dialog.getByRole("group", { name: "Recent" }).getByRole("option")).toContainText(["Details"]);
});

test("> runs actions and # goes to a heading", async ({ page }) => {
	await page.goto("/");
	const dialog = await search(page, "> dark");
	await expect(dialog.getByRole("option")).toHaveCount(1);
	await page.keyboard.press("Enter");
	await expect(page.locator("html")).toHaveAttribute("data-pc-theme", "dark");
	await expect(dialog).toBeHidden();
	await search(page, "# adding");
	await expect(dialog.getByRole("option", { selected: true })).toHaveText("Adding a page");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/#adding-a-page$/);
});

test("selected text is filled in", async ({ page }) => {
	await page.goto("/blocks/details/");
	await page.locator("h1").evaluate((title) => getSelection()?.selectAllChildren(title));
	await page.keyboard.press("Control+k");
	await expect(page.getByRole("combobox")).toHaveValue(/Details/);
});

test("Data Saver turns the preview off", async ({ page }) => {
	await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
	await page.goto("/");
	const dialog = await search(page, "lamp");
	await dialog.getByRole("option").first().waitFor();
	await page.waitForTimeout(400);
	await expect(dialog.locator(".pc-search-preview")).toBeEmpty();
});

test("an index that does not load is an error, not silence", async ({ page, pageErrors }) => {
	await page.route("**/search/**", (route) => route.abort());
	await page.goto("/");
	const dialog = await search(page, "lamp");
	await expect(dialog.getByRole("status")).toHaveText("The search index did not load.");
	await page.waitForTimeout(200);
	await page.unroute("**/search/**");
	await dialog.getByRole("option", { name: "Try again" }).click();
	await expect(dialog.getByRole("option").first()).not.toHaveText("Try again");
	pageErrors.length = 0;
});

for (const scheme of ["light", "dark"] as const) {
	test(`has no accessibility problems, ${scheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
		await page.goto("/");
		const dialog = await search(page, "lamp");
		await expect(dialog.getByRole("option").first()).toBeVisible();
		await expect(dialog.locator(".pc-search-page")).toBeVisible();
		const { violations } = await new AxeBuilder({ page }).include(".pc-search").exclude(".pc-search-preview").analyze();
		expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
	});
}

test("fits a phone", async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 640 });
	await page.goto("/");
	await page.getByRole("button", { name: /search/i }).first().click();
	const dialog = page.getByRole("dialog", { name: "Search" });
	await page.keyboard.type("lamp");
	await expect(dialog.getByRole("option").first()).toBeVisible();
	expect(await dialog.evaluate((box) => box.scrollWidth <= innerWidth)).toBe(true);
	await dialog.getByRole("button", { name: "Close search" }).click();
	await expect(dialog).toBeHidden();
});

test("a search field in the page opens the search of the header, and gets the focus back", async ({ page }) => {
	await page.goto("/blocks/quotes-and-colors/");
	const field = page.getByRole("main").getByRole("button", { name: "Search the docs" });
	await field.click();
	const dialog = page.getByRole("dialog", { name: "Search" });
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(field).toBeFocused();
});
