import type { Page } from "@playwright/test";
import { expect, test } from "../support/dev-site";

const page = (title: string, more = "") => `---\ntitle: ${title}\n${more}---\n\nA lamp gives light.\n`;
const config = (options: object) => `export default ${JSON.stringify(options)};`;
const files = { "content/index.md": page("Home"), "content/guide/lamp.md": page("Lamp"), "content/guide/wire.md": page("Wire") };

/** What a service gets. Its server is not asked, and the page does not look like one that a test drives. */
async function messages(browser: Page, server: string): Promise<{ path: string; body: Record<string, unknown> }[]> {
	const sent: { path: string; body: Record<string, unknown> }[] = [];
	await browser.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
	await browser.route(`${server}/**`, (route) => {
		sent.push({ path: new URL(route.request().url()).pathname, body: JSON.parse(route.request().postData() ?? "{}") });
		return route.fulfill({ status: 202, headers: { "access-control-allow-origin": "*" } });
	});
	return sent;
}

test("plausible hears about visits, searches without a result and missing pages", async ({ page: browser, startBuilt, pageErrors }) => {
	const sent = await messages(browser, "https://plausible.io");
	const site = await startBuilt({ ...files, "pancakemd.config.ts": config({ analytics: { service: "plausible", id: "docs.example.com" } }) });
	await browser.goto(`${site.url}guide/lamp/`);
	await expect.poll(() => sent.length).toBe(1);
	expect(sent[0]).toEqual({ path: "/api/event", body: { n: "pageview", u: `${site.url}guide/lamp/`, d: "docs.example.com", r: null, i: true } });

	await browser.evaluate(() => Object.assign(window, { stays: true }));
	await browser.locator(".pc-sidebar").getByRole("link", { name: "Wire" }).click();
	await expect.poll(() => sent.at(-1)?.body.u).toBe(`${site.url}guide/wire/`);
	expect(sent).toHaveLength(2);
	expect(await browser.evaluate(() => "stays" in window)).toBe(true);

	await browser.keyboard.press("Control+k");
	await browser.keyboard.type("zeppelin");
	await expect.poll(() => sent.at(-1)?.body, { timeout: 8000 }).toMatchObject({ n: "Search without result", p: { query: "zeppelin" } });
	expect(sent).toHaveLength(3);

	await browser.goto(`${site.url}gone/`);
	await expect.poll(() => sent.at(-1)?.body).toMatchObject({ n: "Page not found", p: { path: "/gone/" } });
	pageErrors.length = 0;
});

for (const [service, server, path, body] of [
	["umami", "https://stats.example.com", "/api/send", { type: "event", payload: { website: "site-id", url: "/" } }],
	["posthog", "https://eu.i.posthog.com", "/i/v0/e/", { api_key: "site-id", event: "$pageview", distinct_id: "$posthog_cookieless" }],
] as const) {
	test(`${service} gets a visit at its own server, and nothing stays in the browser`, async ({ page: browser, context, startBuilt }) => {
		const sent = await messages(browser, server);
		const site = await startBuilt({ ...files, "pancakemd.config.ts": config({ analytics: { service, id: "site-id", server }, lastUpdated: false }) });
		await browser.goto(site.url);
		await expect.poll(() => sent.length).toBe(1);
		expect(sent[0]?.path).toBe(path);
		expect(sent[0]?.body).toMatchObject(body);
		expect(await context.cookies()).toEqual([]);
		expect(await browser.evaluate(() => Object.keys({ ...localStorage, ...sessionStorage }).filter((key) => !key.startsWith("pc-")))).toEqual([]);
	});
}

test("comments load when a reader gets to the end of a post, and follow the theme", async ({ page: browser, startBuilt }) => {
	let loads = 0;
	await browser.route("https://giscus.app/**", (route) => {
		loads++;
		return route.fulfill({ contentType: "text/javascript", body: "" });
	});
	const comments = { repo: "acme/lantern", repoId: "R_1", category: "Announcements", categoryId: "D_1" };
	const long = "A lamp gives light.\n\n".repeat(200);
	const site = await startBuilt({
		...files,
		"content/blog/index.md": page("Blog"),
		"content/blog/news.md": page("News", "date: 2026-12-01\n") + long,
		"content/blog/quiet.md": page("Quiet", "date: 2026-12-02\ncomments: false\n"),
		"content/guide/wire.md": page("Wire", "comments: true\n"),
		"pancakemd.config.ts": config({ comments }),
	});
	const section = browser.getByRole("region", { name: "Comments" });
	await browser.goto(`${site.url}blog/news/`);
	await expect(section).toBeAttached();
	await browser.waitForLoadState("networkidle");
	expect(loads).toBe(0);
	await browser.mouse.wheel(0, 100_000);
	const script = section.locator("script");
	await expect(script).toHaveAttribute("data-category-id", "D_1");
	await expect(script).toHaveAttribute("data-repo-id", "R_1");
	expect(loads).toBe(1);

	await browser.goto(`${site.url}guide/wire/`);
	await expect(section).toBeAttached();
	for (const route of ["blog/quiet/", "guide/lamp/", "blog/"]) {
		await browser.goto(site.url + route);
		await expect(section).toHaveCount(0);
	}
});
