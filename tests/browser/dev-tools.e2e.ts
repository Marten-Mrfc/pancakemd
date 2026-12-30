import { expect, test } from "../support/dev-site";

const page = (body: string) => `---\ntitle: Home\n---\n\n${body}\n`;
const TABS = (text: string) => `<Tabs>\n<Tab label="One">First panel.</Tab>\n<Tab label="Two">\n\nSecond ${text}.\n\nStays.\n\n</Tab>\n</Tabs>`;
const PROBE = (value: string) => `export default () => <b class="probe">{${value}}</b>;\n`;

test("an edit inside a tab keeps the tab open and leaves other elements alone", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page(`Top.\n\n${TABS("panel")}\n\nBottom.`) });
	await browser.goto(site.url);
	await browser.getByRole("tab", { name: "Two" }).click();
	await browser.evaluate(() => {
		for (const paragraph of document.querySelectorAll(".pc-content p")) {
			(paragraph as HTMLElement).dataset.seen = "yes";
		}
	});
	site.write("content/index.mdx", page(`Top.\n\nAdded.\n\n${TABS("version")}\n\nBottom.`));
	await expect(browser.getByText("Second version.")).toBeVisible();
	await expect(browser.getByRole("tab", { name: "Two" })).toHaveAttribute("aria-selected", "true");
	for (const text of ["Top.", "Stays.", "Bottom."]) {
		await expect(browser.getByText(text, { exact: true })).toHaveAttribute("data-seen", "yes");
	}
	await expect(browser.locator(".pc-content > p")).toHaveText(["Top.", "Added.", "Bottom."]);
	await browser.getByRole("tab", { name: "One" }).click();
	await expect(browser.getByText("First panel.")).toBeVisible();
});

test("many edits in a row end up the same as a fresh page", async ({ page: browser, startDev }) => {
	const blocks = ["Alpha.", "- one\n- two\n- three", "> Quote.", "## Heading", TABS("panel"), "Omega."];
	const versions = [
		[0, 1, 2, 3, 4, 5],
		[5, 1, 3, 4],
		[0, 1, 4, 5, 2],
		[],
		[3, 2, 1, 0],
		[4, 1, 4, 5],
	].map((order) => page(order.map((index) => blocks[index]).join("\n\n")));
	const site = await startDev({ "content/index.mdx": page("Start.") });
	await browser.goto(site.url);
	for (const [i, version] of versions.entries()) {
		site.write("content/index.mdx", `${version}\nVersion ${i}.\n`);
		await expect(browser.getByText(`Version ${i}.`)).toBeVisible();
		const same = await browser.evaluate(async () => {
			const fresh = new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), "text/html");
			const text = (root: Document) => root.querySelector(".pc-content")?.textContent?.replace(/\s+/g, " ");
			return [text(document), text(fresh)];
		});
		expect(same[0]).toBe(same[1]);
	}
});

test("a broken component shows an error over the last good page, until it is fixed", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page("Text.\n\n<Probe />"), "components/Probe.tsx": PROBE('"works"') });
	await browser.goto(site.url);
	await expect(browser.locator(".probe")).toHaveText("works");
	const dialog = browser.getByRole("dialog", { name: "This page has an error" });

	site.write("components/Probe.tsx", "export default () => <b>;\n");
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("components/Probe.tsx");
	await expect(browser.locator(".probe")).toHaveText("works");
	await browser.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	site.write("components/Probe.tsx", PROBE('"back"'));
	await expect(browser.locator(".probe")).toHaveText("back");
	await expect(dialog).toBeHidden();
});

test("several errors are shown one at a time, and a note says when they are gone", async ({ page: browser, startDev }) => {
	const broken = (message: string) => `export default function Broken() {\n\tthrow new Error("${message}");\n}\n`;
	const site = await startDev({
		"content/index.mdx": page("<Left />\n\n<Right />"),
		"components/Left.tsx": broken("no left"),
		"components/Right.tsx": broken("no right"),
	});
	await browser.goto(site.url);
	const dialog = browser.getByRole("dialog", { name: "2 errors" });
	await expect(dialog.getByRole("heading")).toContainText("no left");
	await browser.keyboard.press("ArrowRight");
	await expect(dialog.getByRole("heading")).toContainText("no right");
	await expect(dialog).toContainText("components/Right.tsx:2");
	await dialog.getByRole("button", { name: "Next error" }).click();
	await expect(dialog.getByRole("heading")).toContainText("no left");

	site.write("content/index.mdx", page("Fine."));
	await expect(dialog).toBeHidden();
	await expect(browser.getByText("The page works again.")).toBeVisible();
	await expect(browser.getByText("The page works again.")).toBeHidden();
});

test("the toolbar lists problems, and finds the component behind a part", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page(":::note\nBody.\n:::\n\n<Nope />") });
	await browser.goto(site.url);
	await browser.getByRole("button", { name: "1 problem on this page" }).click();
	const panel = browser.getByRole("dialog", { name: "PancakeMD dev tools" });
	await expect(panel).toContainText('unknown component "Nope"');
	await expect(panel).toContainText("content/index.mdx:9");

	await panel.getByRole("button", { name: "Find a component" }).click();
	await expect(browser.getByText("Point at a part of the page")).toBeVisible();
	await browser.getByText("Body.", { exact: true }).hover();
	await expect(browser.getByText("pancakemd eject Aside")).toBeVisible();
	await browser.keyboard.press("Escape");
	await expect(browser.getByText("pancakemd eject Aside")).toBeHidden();
});

test("a fixed problem leaves the toolbar without a reload", async ({ page: browser, startDev }) => {
	const site = await startDev({ "content/index.mdx": page("<Nope />") });
	await browser.goto(site.url);
	await expect(browser.getByRole("button", { name: "1 problem on this page" })).toBeVisible();
	site.write("content/index.mdx", page("Fine."));
	await expect(browser.getByRole("button", { name: "PancakeMD dev tools", exact: true }).locator("svg")).toBeVisible();
});
