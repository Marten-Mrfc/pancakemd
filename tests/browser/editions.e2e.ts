import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "../support/dev-site";

const page = (title: string, body = "Text.") => `---\ntitle: ${title}\n---\n\n${body}\n`;
const files = {
	"content/index.md": page("Home"),
	"content/guide/setup.md": page("Setup"),
	"content/nl/guide/setup.md": page("Installeren"),
	"content/ar/index.md": page("أهلا"),
	"pancakemd.config.ts":
		'export default { languages: ["en", "nl", "ar"], versions: [{ label: "2.0" }, { label: "1.0", href: "https://old.example.com/" }] };',
};

test("search stays within the language, and can switch to another", async ({ page: browser, startDev }) => {
	const site = await startDev(files);
	await browser.goto(`${site.url}nl/guide/setup/`);
	await browser.keyboard.press("Control+k");
	await browser.keyboard.type("installeren");
	const option = browser.getByRole("option", { selected: true });
	await expect(option).toHaveAttribute("href", /^\/nl\/guide\/setup\//);
	await browser.keyboard.press("Control+a");
	await browser.keyboard.type("> english");
	await expect(option).toContainText("English");
	await browser.keyboard.press("Enter");
	await expect(browser).toHaveURL(`${site.url}guide/setup/`);
});

test("the language switch works with the keyboard and stays on the page", async ({ page: browser, startDev }) => {
	const site = await startDev(files);
	await browser.goto(`${site.url}guide/setup/`);
	const button = browser.getByRole("button", { name: "Language: English" });
	await button.focus();
	await browser.keyboard.press("Enter");
	const dutch = browser.getByRole("link", { name: "Nederlands" });
	await expect(dutch).toBeVisible();
	await browser.keyboard.press("Escape");
	await expect(dutch).toBeHidden();
	await expect(button).toBeFocused();
	await browser.keyboard.press("Enter");
	await browser.keyboard.press("Tab");
	await browser.keyboard.press("Tab");
	await expect(dutch).toBeFocused();
	await browser.keyboard.press("Enter");
	await expect(browser).toHaveURL(`${site.url}nl/guide/setup/`);
	await expect(browser.getByRole("heading", { name: "Installeren" })).toBeVisible();
	await expect(browser.locator("html")).toHaveAttribute("lang", "nl");
});

for (const colorScheme of ["light", "dark"] as const) {
	test(`open lists and notices are accessible in ${colorScheme}`, async ({ page: browser, startDev }) => {
		const site = await startDev(files);
		await browser.emulateMedia({ colorScheme, reducedMotion: "reduce" });
		await browser.goto(`${site.url}ar/guide/setup/`);
		await expect(browser.locator(".pc-notice")).toBeVisible();
		await browser.getByRole("button", { name: "Version: 2.0" }).click();
		await expect(browser.getByRole("link", { name: "1.0" })).toBeVisible();
		await browser.waitForTimeout(200);
		expect((await new AxeBuilder({ page: browser }).analyze()).violations.map(({ id }) => id)).toEqual([]);
	});
}

test("the switches are in the menu on a phone", async ({ page: browser, startDev }) => {
	const site = await startDev(files);
	await browser.setViewportSize({ width: 360, height: 700 });
	await browser.goto(`${site.url}ar/`);
	await expect(browser.locator(".pc-header-inner > .pc-switch").first()).toBeHidden();
	await browser.getByRole("button", { name: "Menu", exact: true }).click();
	await browser.getByRole("dialog").getByRole("button", { name: /^Language/ }).click();
	const list = browser.getByRole("dialog").getByRole("navigation", { name: "Language" });
	await expect(list).toBeInViewport({ ratio: 1 });
	await list.getByRole("link", { name: "English" }).click();
	await expect(browser).toHaveURL(site.url);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });
	test("the switches still work", async ({ page: browser, startDev }) => {
		const site = await startDev(files);
		await browser.setViewportSize({ width: 360, height: 700 });
		await browser.goto(`${site.url}guide/setup/`);
		await browser.locator(".pc-header-inner > .pc-languages button").click();
		await browser.getByRole("link", { name: "Nederlands" }).press("Enter");
		await expect(browser).toHaveURL(`${site.url}nl/guide/setup/`);
	});
});
