import type { Page } from "@playwright/test";
import { expect, test } from "../support/dev-site";

const page = (body: string) => `---\ntitle: Home\n---\n\n${body}\n`;
const TABS = '<Tabs>\n<Tab label="One">First panel.</Tab>\n<Tab label="Two">Second panel.</Tab>\n</Tabs>';

test("an edit shows without a reload, and components keep working", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page(`Before.\n\n${TABS}`) });
	await browser.goto(site.url);
	await browser.evaluate(() => Object.assign(window, { sameDocument: true }));

	site.write("content/index.mdx", page(`After.\n\n${TABS}`));
	await expect(browser.getByText("After.")).toBeVisible();
	expect(await browser.evaluate(() => "sameDocument" in window)).toBe(true);

	await browser.getByRole("tab", { name: "Two" }).click();
	await expect(browser.getByText("Second panel.")).toBeVisible();
	await expect(browser.getByText("First panel.")).toBeHidden();
});

test("a page that did not have a component gets a working one", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page("Nothing yet.") });
	await browser.goto(site.url);
	site.write("content/index.mdx", page(TABS));
	await browser.getByRole("tab", { name: "Two" }).click();
	await expect(browser.getByText("Second panel.")).toBeVisible();
});

test("a user's style and script apply while dev runs", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.md": page(":::note\nBody.\n:::"), "components/Aside.css": "" });
	await browser.goto(site.url);
	const aside = browser.locator(".pc-aside");
	site.write("components/Aside.css", ".pc-aside { background: rgb(1, 2, 3); }");
	await expect(aside).toHaveCSS("background-color", "rgb(1, 2, 3)");

	site.write(
		"components/Mark.client.ts",
		'import { behavior } from "pancakemd/client";\n\nexport default behavior(".pc-aside", (root) => {\n\troot.dataset.marked = "yes";\n});\n',
	);
	await expect(aside).toHaveAttribute("data-marked", "yes");
});

const marked = (browser: Page) => browser.evaluate(() => Object.assign(window, { sameDocument: true }));
const isSameDocument = (browser: Page) => browser.evaluate(() => "sameDocument" in window);
const counter = (label: string) => `export default () => (\n\t<div class="counter">\n\t\t<button type="button">${label}</button> <output>0</output>\n\t</div>\n);\n`;
const COUNTER = [
	'import { behavior } from "pancakemd/client";',
	'export default behavior(".counter", (root, { signal }) => {',
	'\tconst output = root.querySelector("output")!;',
	'\troot.querySelector("button")!.addEventListener("click", () => (output.textContent = String(Number(output.textContent) + 1)), { signal });',
	"});\n",
].join("\n");

test("a component edit shows without a reload, and only that component starts again", async ({ page: browser, startDev }) => {
	const site = await startDev({
		"content/index.mdx": page(`<Counter />\n\n${TABS}`),
		"components/Counter.tsx": counter("Count"),
		"components/Counter.client.ts": COUNTER,
	});
	await browser.goto(site.url);
	await marked(browser);
	await browser.getByRole("tab", { name: "Two" }).click();
	await browser.getByRole("button", { name: "Count", exact: true }).click();

	site.write("components/Counter.tsx", counter("Count again"));
	await browser.getByRole("button", { name: "Count again" }).click();
	await expect(browser.locator(".counter output")).toHaveText("1");
	await expect(browser.getByText("Second panel.")).toBeVisible();
	expect(await isSameDocument(browser)).toBe(true);
});

test("a change around the content shows without a reload, and the header keeps working", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.md": page("Hello."), "content/guide/one.md": page("Text."), "pancakemd.config.json": '{ "title": "First name" }' });
	await browser.goto(site.url);
	await marked(browser);
	site.write("components/Footer.tsx", "export default () => <footer>my own footer</footer>;\n");
	await expect(browser.getByText("my own footer")).toBeVisible();
	site.write("pancakemd.config.json", '{ "title": "Second name", "links": [{ "label": "Shop", "href": "/guide/one/" }] }');
	await expect(browser.getByRole("banner").getByRole("link", { name: "Second name" })).toBeVisible();
	await expect(browser.getByRole("banner").getByRole("link", { name: "Shop" })).toBeVisible();
	await expect(browser).toHaveTitle(/Second name/);

	const theme = () => browser.evaluate(() => document.documentElement.dataset.pcTheme);
	const before = await theme();
	await browser.locator(".pc-theme").first().click();
	await expect.poll(theme).not.toBe(before);
	await browser.locator(".pc-search-open").click();
	await expect(browser.locator(".pc-search")).toBeVisible();
	await browser.keyboard.press("Escape");
	await browser.setViewportSize({ width: 390, height: 800 });
	await browser.locator(".pc-menu-open").click();
	await expect(browser.locator(".pc-menu")).toBeVisible();
	expect(await isSameDocument(browser)).toBe(true);
});

test("a change just after a page opened shows without a reload", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.md": page("Hello.") });
	await browser.routeWebSocket(/live$/, (tab) => {
		const server = tab.connectToServer();
		tab.onMessage((message) => void setTimeout(() => server.send(message), 1000));
	});
	await browser.goto(site.url);
	await marked(browser);
	site.write("components/Footer.tsx", "export default () => <footer>my own footer</footer>;\n");
	await expect(browser.getByText("my own footer")).toBeVisible();
	expect(await isSameDocument(browser)).toBe(true);
});

test("a changed part with a script in it reloads the page, so that the script runs", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.md": page("Hello.") });
	await browser.goto(site.url);
	await marked(browser);
	const code = 'document.documentElement.dataset.ran = "yes"';
	site.write("components/Footer.tsx", `import { raw } from "pancakemd";\nexport default () => <footer><script>{raw(${JSON.stringify(code)})}</script></footer>;\n`);
	await expect(browser.locator("html")).toHaveAttribute("data-ran", "yes");
	expect(await isSameDocument(browser)).toBe(false);
});

test("a layout of the user without regions still shows edits", async ({ page: browser, startDev }) => {
	const site = await startDev({
		"content/index.md": page("First."),
		"components/Layout.tsx": "export default ({ content }) => <html><body><article>{content}</article></body></html>;\n",
	});
	await browser.goto(site.url);
	site.write("content/index.md", page("Second."));
	await expect(browser.getByText("Second.")).toBeVisible();
});

test("the last good version stays while a component is broken, and every tab follows", async ({ page: browser, context, startDev }) => {
	const component = (body: string) => `export default ({ name }) => <b>${body}</b>;\n`;
	const site = await startDev({ "content/index.mdx": page("<Probe />"), "content/other.md": page("Other page."), "components/Probe.tsx": component("good") });
	const second = await context.newPage();
	const other = await context.newPage();
	await Promise.all([browser.goto(site.url), second.goto(site.url), other.goto(`${site.url}other/`)]);
	await marked(other);

	site.write("components/Probe.tsx", component("{name.length}"));
	for (const tab of [browser, second]) {
		await expect(tab.getByRole("dialog").first()).toBeVisible();
		await expect(tab.getByText("good")).toBeAttached();
	}
	site.write("components/Probe.tsx", component("better"));
	for (const tab of [browser, second]) {
		await expect(tab.getByText("better")).toBeVisible();
		await expect(tab.getByRole("dialog")).toHaveCount(0);
	}
	expect(await isSameDocument(other)).toBe(true);
});

test("text can be written while a component does not load", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page("<Probe />\n\nFirst."), "components/Probe.tsx": "export default () => <b>good</b>;\n" });
	await browser.goto(site.url);
	site.write("components/Probe.tsx", "export default (");
	await expect(browser.getByRole("dialog").first()).toBeVisible();
	site.write("content/index.mdx", page("<Probe />\n\nSecond."));
	await expect(browser.getByText("Second.")).toBeAttached();
	await expect(browser.getByText("good")).toBeAttached();
	await expect(browser.getByRole("dialog").first()).toBeVisible();
});

test("the first component of a kind works without a reload", async ({ page: browser, startDev, pageErrors }) => {
	const site = await startDev({ "content/index.md": page("## Start\n\nHello.\n\n## Last\n\nEnd.") });
	await browser.goto(`${site.url}?os=macos`);
	await marked(browser);
	site.write("content/index.md", page("## Start\n\n:::only{os=windows}\nFor Windows.\n:::\n\n:::only{os=macos}\nFor macOS.\n:::\n\n## Last\n\nEnd."));
	await expect(browser.getByText("For macOS.")).toBeVisible();
	await expect(browser.getByText("For Windows.")).toBeHidden();
	await expect(browser.locator(".pc-toc [aria-current]")).toHaveCount(0);
	expect(await isSameDocument(browser)).toBe(true);
	expect(pageErrors).toEqual([]);
});

test("a page that comes, moves and goes reaches the sidebar and the title", async ({ page: browser, startDev, pageErrors }) => {
	const site = await startDev({ "content/index.md": page("Hello."), "content/guide/one.md": "---\ntitle: One\n---\n\nText.\n" });
	await browser.goto(`${site.url}guide/one/`);
	await marked(browser);
	const sidebar = browser.locator("#pc-sidebar");
	site.write("content/guide/two.md", "---\ntitle: Two\n---\n\nText.\n");
	await expect(sidebar.getByRole("link", { name: "Two" })).toBeVisible();
	site.remove("content/guide/two.md");
	await expect(sidebar.getByRole("link", { name: "Two" })).toHaveCount(0);
	site.write("content/guide/one.md", "---\ntitle: First & best\n---\n\nText.\n");
	await expect(browser).toHaveTitle(/^First & best/);
	expect(await isSameDocument(browser)).toBe(true);
	site.remove("content/guide/one.md");
	await expect(browser.getByRole("heading", { name: "Page not found" })).toBeVisible();
	site.write("content/guide/one.md", "---\ntitle: Back\n---\n\nText.\n");
	await expect(browser.getByRole("heading", { name: "Back" })).toBeVisible();
	expect(pageErrors.every((error) => error.includes("404"))).toBe(true);
	pageErrors.length = 0;
});

test("an edit leaves the blocks around it alone, also when a script changed the text", async ({ page: browser, startDev, pageErrors }) => {
	const text = (word: string) => page(`${TABS}\n\n${word} one.\n\n\`\`\`ts\nconst lamp = "${word}";\n\`\`\`\n\n<p>Not closed ${word}\n\nLast.`);
	const site = await startDev({ "content/index.mdx": page(TABS), "content/long.md": text("First") });
	await browser.goto(`${site.url}long/`);
	await marked(browser);
	await browser.getByText("Last.").evaluate((element) => Object.assign(element, { isSame: true }));
	const isSame = () => browser.getByText("Last.").evaluate((element) => "isSame" in element);

	site.write("content/long.md", text("Second"));
	await expect(browser.getByText("Second one.")).toBeVisible();
	await expect(browser.locator(".pc-code")).toContainText('"Second"');
	expect(await isSame()).toBe(true);

	await browser.locator(".pc-content").evaluate((content) => content.prepend(document.createElement("p")));
	site.write("content/long.md", text("Third"));
	await expect(browser.getByText("Third one.")).toBeVisible();
	await expect(browser.locator(".pc-code")).toContainText('"Third"');
	await expect(browser.getByText("Not closed Second")).toHaveCount(0);
	site.write("content/long.md", text("Fourth"));
	await expect(browser.getByText("Fourth one.")).toBeVisible();
	await expect(browser.getByText("Not closed Third")).toHaveCount(0);
	await browser.locator(".pc-code").hover();
	await browser.locator(".pc-code .pc-copy").first().click();
	expect(await isSameDocument(browser)).toBe(true);
	expect(pageErrors).toEqual([]);
});
