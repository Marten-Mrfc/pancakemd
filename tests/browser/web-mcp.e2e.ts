import type { Page } from "@playwright/test";
import { expect, test } from "../support/dev-site";

const page = (title: string, body = "Text.") => `---\ntitle: ${title}\n---\n\n${body}\n`;
const files = {
	"content/index.md": page("Home"),
	"content/guide/lamp.md": page("Lamp", "A lamp gives light.\n\n## Colours\n\nIt can be red.\n\n## Power\n\nIt uses 5 watts."),
	"pancakemd.config.ts": 'export default { title: "Lantern", base: "/docs/" };',
};
/** What the pages of Chrome 149 to 165 have. Newer drafts are tried with a stand-in below. */
interface Tool {
	name: string;
	inputSchema: string;
}
interface ModelContext {
	getTools(): Promise<Tool[]>;
	executeTool(tool: Tool, input: object | string): Promise<string>;
}

test.use({ launchOptions: { args: ["--enable-features=WebMCP"] } });

const names = (page: Page) =>
	page.evaluate(async () => (await (document as unknown as { modelContext: ModelContext }).modelContext.getTools()).map(({ name }) => name).sort());
const call = (page: Page, name: string, input: object) =>
	page.evaluate(
		async ([name, input]) => {
			const { modelContext } = document as unknown as { modelContext: ModelContext };
			const tool = (await modelContext.getTools()).find((tool) => tool.name === name);
			if (!tool) {
				return "no tool";
			}
			// Earlier versions of Chrome take the input as JSON.
			const isJson = (error: Error) => /parse input|not of type/.test(error.message);
			return modelContext.executeTool(tool, input).catch((error: Error) => {
				if (isJson(error)) {
					return modelContext.executeTool(tool, JSON.stringify(input));
				}
				throw error;
			});
		},
		[name, input] as const,
	);

test("an agent in Chrome searches, reads and opens pages", async ({ page: browser, startBuilt }) => {
	const site = await startBuilt(files);
	await browser.goto(`${site.url}docs/guide/lamp/`);
	await expect.poll(() => names(browser)).toEqual(["list_pages", "open_page", "read_page", "search_docs"]);
	expect(await call(browser, "search_docs", { query: "watts" })).toContain("Path: /guide/lamp/");
	expect(await call(browser, "read_page", {})).toContain("A lamp gives light.");
	const section = await call(browser, "read_page", { path: "/docs/guide/lamp/", section: "Power" });
	expect(section).toContain("5 watts");
	expect(section).not.toContain("red");
	expect(await call(browser, "list_pages", {})).toContain("Lamp");
	expect(await call(browser, "open_page", { path: "/" })).toContain("/docs/");
	await expect(browser).toHaveURL(`${site.url}docs/`);
	await expect.poll(() => names(browser)).toHaveLength(4);
});

test("an address outside the docs is refused", async ({ page: browser, startBuilt, pageErrors }) => {
	const site = await startBuilt(files);
	await browser.goto(`${site.url}docs/`);
	await expect.poll(() => names(browser)).toHaveLength(4);
	for (const path of ["https://evil.example/", "//evil.example/", "javascript:alert(1)", "/docs/../secret"]) {
		await expect(call(browser, "open_page", { path })).rejects.toThrow();
	}
	// Some versions of Chrome log a refusal as an error too.
	expect(pageErrors.splice(0).filter((text) => !text.includes("is not a page of this documentation"))).toEqual([]);
	await expect(browser).toHaveURL(`${site.url}docs/`);
});

test("a site adds and replaces tools, and webmcp: false leaves them all out", async ({ page: browser, startBuilt }) => {
	const own = `import { webTools } from "pancakemd/theme/WebMcp.client";
export default webTools([
	{ name: "check_status", description: "Says whether it works", effect: "none", run: () => "All fine" },
	{ name: "open_page", description: "Another one", run: () => "Mine" },
]);`;
	const site = await startBuilt({ ...files, "components/WebMcp.client.ts": own });
	await browser.goto(`${site.url}docs/`);
	await expect.poll(() => names(browser)).toHaveLength(5);
	expect(await call(browser, "check_status", {})).toContain("All fine");
	expect(await call(browser, "open_page", {})).toContain("Mine");
	const off = await startBuilt({ ...files, "pancakemd.config.ts": "export default { webmcp: false };" });
	await browser.goto(off.url, { waitUntil: "networkidle" });
	expect(await names(browser)).toEqual([]);
});

test("the newer draft with window.toolManager gets the same tools", async ({ page: browser, startBuilt }) => {
	const site = await startBuilt(files);
	await browser.addInitScript(() => {
		const tools: unknown[] = [];
		Object.assign(window, { tools, toolManager: { registerTool: async (tool: unknown) => void tools.push(tool), waitForToolsUntil: () => {} } });
	});
	await browser.goto(`${site.url}docs/guide/lamp/`);
	const read = () =>
		browser.evaluate(() =>
			(window as unknown as { tools: { name: string; naturalLanguageProperties: { outputSchema: object; annotations: { effectHint: string } } }[] }).tools.map(
				({ name, naturalLanguageProperties: { outputSchema, annotations } }) => `${name} ${annotations.effectHint} ${JSON.stringify(outputSchema)}`,
			),
		);
	await expect.poll(async () => (await read()).sort()).toEqual([
		'list_pages none {"type":"string"}',
		'open_page modifies {"type":"string"}',
		'read_page none {"type":"string"}',
		'search_docs none {"type":"string"}',
	]);
});
