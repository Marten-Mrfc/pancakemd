import { expect, test } from "../support/dev-site";

const page = (title: string, body = "Text.") => `---\ntitle: ${title}\n---\n\n${body}\n`;
const start = { "content/index.md": page("Home"), "content/guide/lamp.md": page("Lamp", "A lamp gives light."), "content/public/data/x.md": "x" };

test("with offline, pages and search open without a connection", async ({ page: browser, context, startBuilt }) => {
	const site = await startBuilt({ ...start, "pancakemd.config.ts": "export default { offline: true };" });
	await browser.goto(site.url);
	await browser.evaluate(() => navigator.serviceWorker.ready);
	await expect.poll(() => browser.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
	await browser.waitForLoadState("networkidle");
	await context.setOffline(true);
	await browser.goto(`${site.url}guide/lamp/`);
	await expect(browser.getByText("A lamp gives light.")).toBeVisible();
	await expect(browser.locator(".pc-sidebar")).toBeVisible();
	await browser.keyboard.press("Control+k");
	await browser.keyboard.type("light");
	await expect(browser.getByRole("dialog").getByRole("option").first()).toContainText("Lamp");
});

test("without the option there is no service worker", async ({ page: browser, startBuilt }) => {
	const site = await startBuilt(start);
	expect((await browser.request.get(`${site.url}sw.js`)).status()).toBe(404);
});
