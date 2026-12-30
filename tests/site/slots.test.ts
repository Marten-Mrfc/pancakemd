import { describe, expect, test } from "bun:test";
import { eventually, page, testSite } from "../support/site";

const HOME = { "content/index.md": page("Hello.") };
const slot = (text: string) => `export default ({ page }) => <b>${text} {page.title}</b>;`;

describe("files before and after a layout part", () => {
	test("add to the default and to an override", async () => {
		const site = testSite({
			...HOME,
			"components/PageTitle.before.tsx": slot("above"),
			"components/PageTitle.after.tsx": slot("below"),
			"components/Footer.tsx": "export default () => <footer>mine</footer>;",
			"components/Footer.before.tsx": slot("over"),
			"components/Footer.before.css": "b { color: red; }",
			"components/Footer.before.client.ts":
				'import { behavior } from "pancakemd/client";\nexport default behavior("b", () => console.log("slot-script"));',
		});
		const report = await site.build();
		const html = site.out("index.html");
		expect(report.warnings).toEqual([]);
		expect(html).toContain("<b>above Home</b><h1>Home</h1><b>below Home</b>");
		expect(html).toContain("<b>over Home</b><footer>mine</footer>");
		expect(site.asset("style")).toContain("b{color:red}");
		expect(site.scriptText()).toContain("slot-script");
	});

	test("are filled in for each page around the sidebar, which is rendered once", async () => {
		const site = testSite({
			"content/guide/a.md": page("A.", "First"),
			"content/guide/b.md": page("B.", "Second"),
			"components/Sidebar.before.tsx": slot("on"),
		});
		await site.build();
		expect(site.out("guide/a/index.html")).toMatch(/<nav class="pc-sidebar"[^>]*><b>on First<\/b>/);
		expect(site.out("guide/b/index.html")).toMatch(/<nav class="pc-sidebar"[^>]*><b>on Second<\/b>/);
	});

	test.each([
		["Foter.before", "Did you mean Footer.before.tsx?"],
		["Head.after", "For tags in the head, use Meta.after.tsx"],
		["PageActions.before", "wrap it in PageActions.tsx"],
		["Aside.before", "To add to a component, wrap it in Aside.tsx"],
	])("%s is refused with the way to do it", async (name, hint) => {
		const site = testSite({ ...HOME, [`components/${name}.tsx`]: slot("x") });
		const error = await site.build().catch(String);
		expect(error).toContain(`${name}.tsx`);
		expect(error).toContain(hint);
	});

	test("a mistake names the file's part", async () => {
		const site = testSite({ ...HOME, "components/Footer.after.tsx": 'export default () => { throw new Error("boom"); };' });
		await expect(site.build()).rejects.toThrow("Footer.after failed in index.md: boom");
	});

	test("show up while the dev server runs, and go again", async () => {
		const site = testSite(HOME);
		const { url } = await site.dev();
		await eventually(url, "Hello.");
		site.write("components/Footer.before.tsx", slot("one"));
		await eventually(url, "one");
		site.write("components/Footer.before.tsx", slot("two"));
		const html = await eventually(url, "two");
		expect(html).toContain('data-pc-component="Footer.before"');
	});
});
