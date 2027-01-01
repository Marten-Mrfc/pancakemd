import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { eject } from "../../packages/pancakemd/src/commands/eject";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { type TestSite, eventually, page, testSite } from "../support/site";

const THEME = "node_modules/@acme/docs-theme";
const EXTENDS = 'export default { extends: "@acme/docs-theme" };';

function siteWith(files: Record<string, string> = {}): TestSite {
	return testSite({
		"content/index.md": page('<Plan name="Studio" />\n\n:icon[]{name=acme}'),
		"pancakemd.config.ts": EXTENDS,
		[`${THEME}/package.json`]: '{ "name": "@acme/docs-theme", "version": "1.0.0", "files": ["components"] }',
		[`${THEME}/components/Plan.tsx`]:
			'import { component } from "pancakemd/components";\nconst Kbd = component("Kbd");\nexport default ({ name }) => <p class="plan">{name} <Kbd label="K" /></p>;',
		[`${THEME}/components/Footer.tsx`]:
			'import Default from "pancakemd/theme/Footer";\nexport default (props) => <div class="acme"><Default {...props} /></div>;',
		[`${THEME}/components/PageTitle.after.tsx`]: "export default () => <i>Acme</i>;",
		[`${THEME}/components/theme.css`]:
			'@font-face { font-family: Acme; src: url("./fonts/acme.woff2?v=1#x") format("woff2"); }\n:root { --pc-accent: #0a7d5c; background: url(/dot.svg) }',
		[`${THEME}/components/fonts/acme.woff2`]: "font",
		[`${THEME}/components/icons/acme.svg`]: '<svg viewBox="0 0 24 24"><path d="M1 2h3"/></svg>',
		[`${THEME}/components/Plan.client.ts`]:
			'import { behavior } from "pancakemd/client";\nexport default behavior(".plan", () => console.log("acme-plan"));',
		...files,
	});
}

const OPTIONS = {
	logo: { light: "./logo.svg", dark: "/dark.svg" },
	links: [{ label: "Acme", href: "https://acme.example" }],
	footer: { text: "Made by Acme" },
	announcement: "Acme news",
};
/** Too large to be put in the pages. */
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><!--' + " ".repeat(1500) + "--></svg>";

/** A package without components, only with options. */
function siteWithOptions(options: object, files: Record<string, string> = {}): TestSite {
	return testSite({
		"content/index.md": page("Hello."),
		"content/dark.svg": LOGO,
		"pancakemd.config.ts": EXTENDS,
		[`${THEME}/package.json`]: "{}",
		[`${THEME}/pancakemd.config.json`]: JSON.stringify(options, null, "\t"),
		[`${THEME}/logo.svg`]: LOGO,
		...files,
	});
}

describe("options of a package", () => {
	test("are the defaults of a site, with a logo from the package", async () => {
		const site = siteWithOptions(OPTIONS);
		const report = await site.build();
		expect(report.warnings).toEqual([]);
		const html = site.out("index.html");
		const logo = /<img class="pc-only-light" loading="lazy" src="\/([^"]+)" alt="" width="40" height="20">/.exec(html)?.[1] ?? "";
		expect(logo).toMatch(/^_pancakemd\/assets\/logo\.\w+\.svg$/);
		expect(site.out(logo)).toBe(LOGO);
		expect(html).toContain('src="/dark.svg"');
		expect(site.out("dark.svg")).toBe(LOGO);
		for (const text of ["Made by Acme", "https://acme.example", "Acme news"]) {
			expect(html).toContain(text);
		}
	});

	test("lose from the site, one option at a time, and a later package wins", async () => {
		const site = siteWithOptions(OPTIONS, {
			"pancakemd.config.ts": 'export default { extends: ["@acme/docs-theme", "./more"], footer: { text: "Mine" }, logo: "", announcement: "" };',
			"more/pancakemd.config.json": '{ "links": [{ "label": "More", "href": "https://more.example" }] }',
		});
		await site.build();
		const html = site.out("index.html");
		expect(html).toContain("Mine");
		expect(html).toContain("https://more.example");
		for (const text of ["Made by Acme", "https://acme.example", "Acme news", "pc-only-light"]) {
			expect(html).not.toContain(text);
		}
	});

	test("that belong to one site give a warning with the file, and do nothing", async () => {
		const site = siteWithOptions({ title: "Acme", foter: {}, look: "print" });
		const config = await loadConfig(site.root);
		expect(config.look).toBe("print");
		expect(config.title).not.toBe("Acme");
		expect(config.problems.map(({ message, level }) => `${level}: ${message}`)).toEqual([
			"warning: unknown option foter",
			"warning: a package cannot set title",
		]);
		for (const { file } of config.problems) {
			expect(file?.replaceAll("\\", "/")).toEndWith("@acme/docs-theme/pancakemd.config.json");
		}
	});

	test("with a mistake stop the build", async () => {
		expect(siteWithOptions({ logo: "gone.svg" }).build()).rejects.toThrow("logo names gone.svg, which is not in the package");
		expect(siteWithOptions({ code: { light: "gone.json" } }).build()).rejects.toThrow("code names gone.json");
		expect(siteWithOptions({ look: "loud" }).build()).rejects.toThrow("look needs");
	});

	test("can use an editor theme from the package", async () => {
		const theme = { name: "acme", type: "light", colors: { "editor.background": "#fefdf1", "editor.foreground": "#123456" }, tokenColors: [] };
		const site = siteWithOptions({ code: { light: "code.json" } }, { [`${THEME}/code.json`]: JSON.stringify(theme) });
		await site.build();
		expect(site.asset("style")).toContain("#fefdf1");
	});

	test("change in the browser while the dev server runs", async () => {
		const site = testSite({
			"content/index.md": page("Hello."),
			"pancakemd.config.ts": 'export default { extends: "./shared" };',
			"shared/pancakemd.config.json": '{ "logo": "logo.svg", "footer": { "text": "one" } }',
			"shared/logo.svg": LOGO,
		});
		const { url } = await site.dev();
		const html = await eventually(url, "one");
		const answer = await fetch(new URL(/src="([^"]+logo[^"]+)"/.exec(html)?.[1] ?? "", url));
		expect([answer.headers.get("content-type"), await answer.text()]).toEqual(["image/svg+xml", LOGO]);
		site.write("shared/pancakemd.config.json", '{ "footer": { "text": "two" } }');
		await eventually(url, "two");
		site.write("shared/pancakemd.config.json", '{ "footer": { "text": "three" } }');
		await eventually(url, "three");
	});
});

describe("a package in `extends`", () => {
	test("brings components, slots, styles, a font, an icon and a script", async () => {
		const site = siteWith();
		const report = await site.build();
		expect(report.warnings).toEqual([]);
		const html = site.out("index.html");
		expect(html).toContain('<p class="plan">Studio <span class="pc-kbd">');
		expect(html).toContain('<div class="acme">');
		expect(html).toContain("<i>Acme</i>");
		expect(html).toContain('d="M1 2h3"');
		expect(site.scriptText()).toContain("acme-plan");
		const css = site.asset("style");
		const font = /url\("?(\/_pancakemd\/assets\/acme\.\w+\.woff2)\?v=1#x"?\)/.exec(css)?.[1] ?? "";
		expect(site.out(font)).toBe("font");
		expect(css).toContain("url(/dot.svg)");
	});

	test("wins over the theme and loses from the site, which can wrap it", async () => {
		const site = siteWith({
			"components/Footer.tsx":
				'import Base from "@acme/docs-theme/components/Footer";\nexport default (props) => <div id="site"><Base {...props} /></div>;',
			"components/mine.css": ":root { --pc-accent: lime; }",
		});
		await site.build();
		expect(site.out("index.html")).toContain('<div id="site"><div class="acme">');
		const css = site.asset("style");
		const at = [css.lastIndexOf("@layer pc.components"), css.indexOf("@layer pc.package.p1"), css.indexOf("--pc-accent:lime")];
		expect(at).toEqual([...at].sort((a, b) => a - b));
		expect(css.split("--pc-accent:lime")[0]?.trimEnd()).toEndWith("}:root{");
	});

	test("can be a folder beside the site, and a later one wins", async () => {
		const site = siteWith({
			"pancakemd.config.ts": 'export default { extends: ["@acme/docs-theme", "./shared"] };',
			"shared/components/Plan.tsx": "export default () => <u>shared</u>;",
		});
		await site.build();
		expect(site.out("index.html")).toContain("<u>shared</u>");
	});

	test("shows an edit in a folder while the dev server runs", async () => {
		const site = testSite({
			"content/index.md": page("<Plan />"),
			"pancakemd.config.ts": 'export default { extends: "./shared" };',
			"shared/components/Plan.tsx": "export default () => <u>one</u>;",
			"shared/components/a.css": '@font-face { font-family: A; src: url("a.woff2"); }',
			"shared/components/a.woff2": "font",
		});
		const { url } = await site.dev();
		await eventually(url, "one");
		const css = await (await fetch(new URL("/_pancakemd/own.css", url))).text();
		const font = /url\("([^"]+woff2)"\)/.exec(css)?.[1] ?? "";
		const answer = await fetch(new URL(font, url));
		expect([answer.headers.get("content-type"), await answer.text()]).toEqual(["font/woff2", "font"]);
		site.write("shared/components/Plan.tsx", "export default () => <u>two</u>;");
		await eventually(url, "two");
	});

	test.each([
		["@acme/none", "the package @acme/none is not installed. Run: npm install @acme/none"],
		["./none", "the folder ./none does not exist"],
		["pancakemd", "pancakemd has no components folder, no sections folder and no pancakemd.config.json"],
	])("%s is explained", async (name, message) => {
		const site = siteWith({ "pancakemd.config.ts": `export default { extends: "${name}" };` });
		await expect(site.build()).rejects.toThrow(message);
	});

	test("a missing font and a component without export are explained", async () => {
		const font = siteWith({ "components/a.css": "a { background: url(img/no.png) }" });
		await expect(font.build()).rejects.toThrow("there is no file img/no.png next to it");
		const empty = siteWith({ [`${THEME}/components/Plan.tsx`]: "export const a = 1;" });
		await expect(empty.build()).rejects.toThrow('Plan.tsx has no "export default function Plan"');
	});

	test("is what eject starts from", async () => {
		const site = siteWith();
		const { log } = console;
		console.log = () => {};
		try {
			const config = await loadConfig(site.root);
			eject(config, ["Footer", "Header.before"], {});
			eject(config, ["Plan"], { script: true });
			eject(config, ["Plan"], { full: true });
		} finally {
			console.log = log;
		}
		expect(await site.read("components/Footer.tsx")).toContain('from "@acme/docs-theme/components/Footer"');
		expect(await site.read("components/Plan.client.ts")).toContain('from "@acme/docs-theme/components/Plan.client"');
		expect(readdirSync(join(site.root, "components")).sort()).toEqual(["Footer.tsx", "Header.before.tsx", "Plan.client.ts", "Plan.tsx"]);
		const report = await site.build();
		expect(report.warnings).toEqual([]);
		expect(existsSync(join(site.root, "dist/index.html"))).toBe(true);
	});
});
