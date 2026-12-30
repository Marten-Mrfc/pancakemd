import { describe, expect, test } from "bun:test";
import { build } from "pancakemd/api";
import { type TestSite, page, testSite } from "../support/site";

const QUIET = { quiet: true, workers: 1 };
const MANIFEST = '{ "name": "@acme/rocket-docs", "description": "How rockets work." }';

async function home(files: Record<string, string>): Promise<{ html: string; site: TestSite; warnings: string[] }> {
	const site = testSite({ "content/index.md": page("Hello."), ...files });
	const report = await build(site.root, QUIET);
	return { html: site.out("index.html"), site, warnings: report.warnings };
}

describe("a project without a config file", () => {
	test("takes its title and description from package.json", async () => {
		const { html, site } = await home({ "package.json": MANIFEST });
		expect(html).toContain("<title>Rocket docs</title>");
		expect(await site.read("dist/llms.txt")).toContain("How rockets work.");
	});

	test("says that there is no Markdown", async () => {
		await expect(build(testSite({ "package.json": MANIFEST }).root, QUIET)).rejects.toThrow("There is no Markdown in");
	});
});

describe("components", () => {
	test("replaces a part that the default layout uses", async () => {
		const { html } = await home({
			"components/Search.tsx": 'export default function Search() { return <b id="mine">find</b>; }',
			"components/Toc.tsx": "export default function Toc({ page }) { return <i>{page.route}</i>; }",
		});
		expect(html).toContain('<b id="mine">find</b>');
		expect(html).toContain("<i>/</i>");
		expect(html).not.toContain("pc-search-open");
	});

	test("wraps the default it replaces", async () => {
		const { html } = await home({
			"components/PageTitle.tsx":
				'import Default from "pancakemd/theme/PageTitle";\nexport default (props) => <div id="wrap"><Default {...props} /></div>;',
		});
		expect(html).toContain('<div id="wrap"><h1>Home</h1></div>');
	});

	test("lets a replaced layout use the other parts, including the user's", async () => {
		const { html } = await home({
			"components/Layout.tsx":
				'import { Brand, Content } from "pancakemd/components";\nexport default (props) => <html><body><Brand {...props} /><Content {...props} /></body></html>;',
			"components/Brand.tsx": "export default ({ site }) => <em>{site.title}</em>;",
			"package.json": MANIFEST,
		});
		expect(html).toBe(
			'<!doctype html><html><body><em>Rocket docs</em><div class="pc-content" data-pc-ends><p>Hello.</p>\n<span hidden></span></div></body></html>',
		);
	});

	test("finds a new component by tag and by directive", async () => {
		const { html, warnings } = await home({
			"content/index.md": page('<PriceTable plan="a" />\n\n:::price-table{plan="b"}\n:::'),
			"components/PriceTable.tsx":
				"export default (props, context) => <u>{props.plan} on {context.page.route}</u>;",
		});
		expect(html).toContain("<u>a on /</u>");
		expect(html).toContain("<u>b on /</u>");
		expect(warnings).toEqual([]);
	});

	test("gives nested components the page and reaches overrides by name", async () => {
		const { html } = await home({
			"content/index.md": page("<Outer />"),
			"components/Outer.tsx":
				'import { component } from "pancakemd/components";\nconst Kbd = component("Kbd");\nconst Inner = (_props, context) => <s>{context.page.title}</s>;\nexport default () => <><Inner /><Kbd label="X" /></>;',
			"components/Kbd.tsx": "export default ({ label }) => <kbd>my {label}</kbd>;",
		});
		expect(html).toContain("<s>Home</s><kbd>my X</kbd>");
	});

	test("warns when content uses a part of the layout", async () => {
		const { warnings } = await home({ "content/index.md": page("<Header />") });
		expect(warnings).toEqual(["index.md:5: Header is part of the page layout and cannot be used in content"]);
	});

	test("names the file or page when a component is wrong", async () => {
		await expect(home({ "components/Empty.tsx": "export const a = 1;" })).rejects.toThrow("Empty.tsx has no component");
		await expect(home({ "components/Broken.tsx": "export default (" })).rejects.toThrow("Broken.tsx could not be loaded");
		const crash = { "content/index.md": page("<Crash />"), "components/Crash.tsx": 'export default () => { throw new Error("boom"); };' };
		await expect(home(crash)).rejects.toThrow("Crash failed in index.md: boom");
	});
});

describe("styles", () => {
	test("puts the user's styles outside the theme's layers, components last", async () => {
		const { site } = await home({
			"components/Aside.css": ".pc-aside { color: red; }",
			"components/brand.css": '@import url("https://fonts.example/a;b.css");\n:root { --pc-accent: lime; }',
		});
		const css = site.asset("style");
		expect(css).toStartWith(
			'@layer pc.reset,pc.tokens,pc.base,pc.layout,pc.components,pc.utilities;@import url("https://fonts.example/a;b.css");',
		);
		expect(css.trimEnd()).toEndWith("}.pc-aside{color:red}");
		expect(css.indexOf("--pc-accent:lime")).toBeGreaterThan(css.lastIndexOf("@layer pc."));
	});

	test("explains a local @import and a missing style", async () => {
		await expect(home({ "components/a.css": '/* x */ @import "./b.css";' })).rejects.toThrow('cannot @import "./b.css"');
		await expect(home({ "pancakemd.config.ts": 'export default { styles: ["no.css"] };' })).rejects.toThrow("no.css does not exist");
	});

	test("keeps !important out of the theme, where it would beat the user's styles", async () => {
		const theme = `${import.meta.dir}/../../packages/pancakemd/theme`;
		for (const file of new Bun.Glob("**/*.css").scanSync(theme)) {
			expect({ file, important: (await Bun.file(`${theme}/${file}`).text()).includes("!important") }).toEqual({
				file,
				important: false,
			});
		}
	});
});

describe("client scripts", () => {
	test("bundles the user's scripts and drops the ones they replace", async () => {
		const { site } = await home({
			"components/Tabs.client.ts":
				'import base from "pancakemd/theme/Tabs.client";\nimport { behavior } from "pancakemd/client";\nexport default behavior(base.selector, () => console.log("my-tabs"));',
			"components/Search.client.ts": "export default null;",
			"components/analytics.client.ts":
				'import { behavior } from "pancakemd/client";\nexport default behavior("html", () => console.log("my-analytics"));',
		});
		const js = site.asset("client");
		expect(js).toContain("my-tabs");
		expect(js).toContain("my-analytics");
		expect(js).not.toContain("shards.json");
	});

	test("names the script that does not build", async () => {
		await expect(home({ "components/a.client.ts": 'import "./missing";' })).rejects.toThrow("the browser scripts could not be built");
	});
});
