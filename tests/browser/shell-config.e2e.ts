import { expect, test } from "../support/dev-site";

const page = (title: string, body = "Text.") => `---\ntitle: ${title}\n---\n\n${body}\n`;

test("a closed announcement stays closed until its text changes", async ({ page: browser, startDev }) => {
	const config = (text: string) => `export default { announcement: ${JSON.stringify(text)} };`;
	const site = await startDev({ "content/index.md": page("Home"), "pancakemd.config.ts": config("Version 3") });
	await browser.goto(site.url);
	const bar = browser.getByRole("region", { name: "Announcement" });
	await expect(bar).toContainText("Version 3");
	await browser.getByRole("button", { name: "Close announcement" }).click();
	await expect(bar).toBeHidden();
	await browser.reload();
	await expect(bar).toBeHidden();
	await browser.evaluate(() => localStorage.setItem("pc-announcement", "Version 2"));
	await browser.reload();
	await expect(bar).toBeVisible();
});

test("the sidebar remembers closed groups, but always shows the current page", async ({ page: browser, startDev }) => {
	const site = await startDev({
		"content/index.md": page("Home"),
		"content/docs/a.md": page("Alpha"),
		"content/docs/b.md": page("Beta"),
		"content/docs/more/index.md": page("More"),
		"content/docs/more/c.md": page("Gamma"),
	});
	const gamma = browser.locator(".pc-sidebar").getByRole("link", { name: "Gamma" });
	await browser.goto(`${site.url}docs/a/`);
	await expect(gamma).toBeVisible();
	await browser.locator(".pc-nav-toggle").click();
	await expect(gamma).toBeHidden();
	await browser.locator(".pc-sidebar").getByRole("link", { name: "Beta" }).click();
	await expect(browser.getByRole("heading", { name: "Beta" })).toBeVisible();
	await expect(gamma).toBeHidden();

	site.write("content/docs/b.md", page("Beta", "Changed text."));
	await expect(browser.getByText("Changed text.")).toBeVisible();
	await expect(gamma).toBeHidden();

	await browser.goto(`${site.url}docs/more/c/`);
	await expect(gamma).toBeVisible();
	await expect(gamma).toHaveAttribute("aria-current", "page");
});
