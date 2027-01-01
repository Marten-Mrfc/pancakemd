import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { LATER_STYLES, pageFiles } from "../../packages/pancakemd/src/page-files";
import { page, type TestSite, testSite } from "../support/site";

const TABS = '<Tabs>\n<Tab label="A">One</Tab>\n<Tab label="B">Two</Tab>\n</Tabs>';

function scripts(site: TestSite, file: string): string[] {
	return [...site.out(file).matchAll(/<script type="module" src="\/_pancakemd\/assets\/parts-\w+\/([^"]+)"/g)].map((match) => match[1] ?? "");
}

function styles(site: TestSite, file: string): string[] {
	return [...site.out(file).matchAll(/<style data-pc-css="([^"]+)"/g)].map((match) => match[1] ?? "");
}

test("a page loads only the scripts of the components it uses", async () => {
	const site = testSite({
		"content/index.md": page("Only text about `tabs`."),
		"content/tabs.mdx": page(TABS),
		"content/wrapped.mdx": page("<Choice />"),
		"components/Choice.tsx":
			'import { raw } from "pancakemd";\nexport default () => raw(\'<div data-pc-tabs=""></div>\');\n',
	});
	await site.build();
	expect(scripts(site, "index.html")).toEqual(["client.js"]);
	expect(scripts(site, "tabs/index.html")).toEqual(["client.js", "Guide.js"]);
	expect(scripts(site, "wrapped/index.html")).toEqual(["client.js", "Guide.js"]);
	expect(site.scripts().includes("Guide.js")).toBe(true);
});

test("what component scripts share comes from client.js, and import() gets a file of its own", async () => {
	const site = testSite({ "content/index.mdx": page(TABS) });
	await site.build();
	const [tabs] = /[^"]+Guide\.js/.exec(site.out("index.html")) ?? [""];
	expect(site.out(tabs)).toContain('from"./client.js"');
	const others = Array.from(site.out(tabs).matchAll(/"\.\/(shared-[^"]+)"/g), ([, name = ""]) => site.out(tabs.replace(/[^/]+$/, name)));
	expect(others).toEqual([]);
	expect(site.scripts()).toContain("search-box.js");
	expect(site.asset("client")).toContain("./search-box.js");
});

test("a user's script is on every page, also when it replaces a default", async () => {
	const site = testSite({
		"content/index.mdx": page(TABS),
		"components/Tabs.client.ts":
			'import { behavior } from "pancakemd/client";\nexport default behavior(".anything", () => console.log("mine"));\n',
	});
	await site.build();
	expect(scripts(site, "index.html")).toEqual(["client.js"]);
	expect(site.asset("client")).toContain("mine");
	expect(site.scripts().includes("Tabs.js")).toBe(false);
});

test("a page loads only the styles of the components it uses", async () => {
	const site = testSite({ "content/index.md": page("Only text."), "content/tabs.mdx": page(TABS) });
	await site.build();
	expect(styles(site, "index.html")).toEqual(["style"]);
	expect(styles(site, "tabs/index.html")).toEqual(["style", "Tabs"]);
	expect(site.whole("tabs/index.html")).toContain('<style data-pc-css="Tabs">@layer pc.components{');
	expect(site.out("tabs/index.html")).not.toContain('rel="stylesheet"');
	expect(site.asset("style").includes(".pc-panels")).toBe(false);
});

test("a page with highlighted code in a sentence has the colours for it", async () => {
	const site = testSite({ "content/index.md": page("Call `let a = 1`{lang=rust} first."), "content/plain.md": page("Call `it` first.") });
	await site.build();
	expect(site.out("index.html")).toContain('class="pc-k"');
	expect(styles(site, "index.html")).toEqual(["style", "Code"]);
	expect(styles(site, "plain/index.html")).toEqual(["style"]);
});

test("a page whose sidebar has labels has the styles for them, also when its text has none", async () => {
	const site = testSite({
		"content/index.md": page("Text."),
		"content/guide/index.md": page("Text.", "Guide"),
		"content/guide/one.md": "---\ntitle: One\nbadge: new\n---\n\nText.\n",
		"content/other/index.md": page("Text.", "Other"),
		"content/other/two.md": page("Text.", "Two"),
	});
	await site.build();
	expect(styles(site, "guide/index.html")).toContain("Badge");
	expect(styles(site, "other/index.html")).not.toContain("Badge");
});

test("a user's styles for a component are on every page", async () => {
	const site = testSite({ "content/index.mdx": page(TABS), "components/Tabs.css": ".pc-tabs { color: rebeccapurple; }" });
	await site.build();
	expect(site.asset("style").includes(".pc-tabs{color:rebeccapurple}")).toBe(true);
	expect(styles(site, "index.html")).toEqual(["style", "Tabs"]);
});

/** Starts of selectors for parts that are always inside an element that makes a page load the file. */
const INSIDE: Record<string, string[]> = {
	Cmd: ["[data-copy-failed]"],
	Code: [":root", ".pc-pre", ".pc-line", ":is(.pc-line", ":has(> code", ".pc-fold", ".pc-note", ...[..."cpksnftyaebi"].map((kind) => `.pc-${kind}`)],
	CopyButton: [".pc-copy"],
	Errors: [".pc-error"],
	Home: [".pc-", "[data-pc-layout=]"],
	NotFound: [".pc-not"],
	Details: [".pc-chevron", ".pc-more", "[open] > summary"],
	Kbd: [".pc-key", "[data-pc-os=] .pc-keys-"],
	Tabs: [".pc-tab", ".pc-panels"],
};

/** The page writer looks for the same: whole names, so "pc-update" is in "pc-update-date" but not in "pc-updated". */
function triggerPattern(triggers: string[]): RegExp {
	return new RegExp(`(?:${triggers.join("|")})(?![a-z])`);
}

test("every rule in the stylesheet of a component is about something that makes a page load it", async () => {
	const config = await loadConfig(testSite({ "content/index.md": page("Text") }).root);
	const missed = [...pageFiles(config), ...pageFiles({ ...config, inlineStyles: true })]
		.filter(({ kind, name }) => kind === "css" && !LATER_STYLES.has(name))
		.flatMap(({ parts, triggers }) => parts.map((name) => ({ name, triggers })))
		.flatMap(({ name, triggers }) =>
			selectors(readFileSync(join(config.theme, `${name}.css`), "utf8"))
				.filter((selector) => !triggerPattern(triggers.map((trigger) => trigger.replace("<", ""))).test(selector))
				.filter((selector) => !INSIDE[name]?.some((start) => selector.startsWith(start)))
				.map((selector) => `${name}.css: ${selector}`),
		);
	expect(missed).toEqual([]);
});

test("styles for later are written, but no page links them", async () => {
	const site = testSite({ "content/index.md": page("Text") });
	await site.build();
	expect(site.out("index.html")).not.toContain("SearchBox.css");
	const folder = /\/(_pancakemd\/assets\/parts-\w+)\//.exec(site.out("index.html"))?.[1];
	expect(site.out(`${folder}/SearchBox.css`)).toContain(".pc-search-list");
	expect(site.asset("style")).not.toContain(".pc-search-list");
});

/** The selectors of rules that are not nested in another rule. */
function selectors(css: string): string[] {
	const text = css.replace(/\/\*[\s\S]*?\*\/|"[^"]*"/g, "");
	const open: string[] = [];
	const found: string[] = [];
	for (const [, head = "", mark] of text.matchAll(/([^{};]*)([{};])/g)) {
		if (mark === "}") {
			open.pop();
			continue;
		}
		if (mark === "{") {
			if (!head.trim().startsWith("@") && open.every((outer) => /^@(?:media|supports|container|starting-style)/.test(outer))) {
				found.push(...head.split(/,(?![^(]*\))/).map((selector) => selector.trim().replace(/\s+/g, " ")));
			}
			open.push(head.trim());
		}
	}
	return found;
}

test("an empty script of the user turns a default one off", async () => {
	const files = { "content/index.md": page("[Home](./index.md)") };
	const [normal, off] = [testSite(files), testSite({ ...files, "components/peek.client.ts": "" })];
	await normal.build();
	const { warnings } = await off.build();
	expect(warnings).toEqual([]);
	expect(normal.asset("client")).toContain("data-peek");
	expect(off.asset("client")).not.toContain("data-peek");
});

test("a site without styles in its pages links to them, with one file for what most guides use", async () => {
	const site = testSite({ "content/index.mdx": page(TABS), "pancakemd.config.ts": "export default { inlineStyles: false };" });
	await site.build();
	const html = site.out("index.html");
	expect(html).not.toContain("<style data-pc-css");
	expect([...html.matchAll(/<link rel="stylesheet" href="[^"]*\/([A-Za-z]+)\.[^"]*"/g)].map((match) => match[1])).toEqual(["style", "Guide"]);
});

test("styles of the user cannot end the style element", async () => {
	const site = testSite({ "content/index.md": page("Hi."), "components/x.css": '.x::after { content: "</style><b>"; }' });
	await site.build();
	expect(site.whole("index.html")).toContain("<\\/style><b>");
	expect(site.whole("index.html")).not.toContain("</style><b>");
});

test("a page asks for what its scripts import together with them", async () => {
	const site = testSite({ "content/index.md": page("```ts\nconst a = 1; // (1)\n```\n\n1. A note."), "content/log.md": page("```log\n[12:00:01 INFO]: Hi\n```") });
	await site.build();
	for (const file of ["index.html", "log/index.html"]) {
		const html = site.out(file);
		const loaded = new Set([...html.matchAll(/(?:src|modulepreload" href)="\/([^"]+\.js)"/g)].map((match) => match[1] ?? ""));
		for (const script of loaded) {
			for (const [, name] of site.out(script).matchAll(/\bfrom"\.\/([^"]+)"/g)) {
				expect([...loaded].some((path) => path.endsWith(`/${name}`))).toBe(true);
			}
		}
	}
	expect(site.asset("client")).toMatch(/import\("\.\/shared-\w+\.js"\)\.catch\(\(\)=>\{\}\),import\("\.\/search-box\.js"\)/);
});
