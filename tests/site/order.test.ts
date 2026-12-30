import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const all = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map(([, found]) => found ?? "");
const part = (text: string, pattern: RegExp) => pattern.exec(text)?.[0] ?? "";

const SECTIONS = {
	"content/index.md": page("Hi.", "Home"),
	"content/components/index.md": page("::pages", "Components"),
	"content/components/aside.md": page("Text.", "Aside"),
	"content/components/tabs.md": page("Text.", "Tabs"),
	"content/1-guide/index.md": page("::pages", "Guide"),
	"content/1-guide/01-install.md": page("Text.", "Install"),
	"content/1-guide/02-usage.md": page("Text.", "Usage"),
	"content/1-guide/03-faq.md": page("Text.", "Faq"),
	"content/1-guide/hidden.md": "---\ntitle: Hidden\nsidebar: false\n---\n\nText.\n",
};

/** The titles of the guide and the components, in the order of each of the four places. */
async function orders(config: string) {
	const site = testSite({ ...SECTIONS, "pancakemd.config.ts": `export default { title: "Docs", printPage: true, ${config} };\n` });
	expect((await site.build()).warnings).toEqual([]);
	const routes = (folder: string) => new RegExp(`href="/(${folder}/[a-z]+)/"`, "g");
	const inFolder = (pattern: RegExp) =>
		["guide", "components"].flatMap((folder) => all(part(site.out(`${folder}/index.html`), pattern), routes(folder)));
	const listed = (file: string) => all(site.out(file), /\]\(\/((?:guide|components)\/[a-z]+)\.md\)/g).filter((path) => !/index|hidden/.test(path));
	return {
		sidebar: inFolder(/<nav class="pc-sidebar"[\s\S]*?<\/nav>/),
		pages: inFolder(/<main[\s\S]*<\/main>/).filter((route, i, list) => list.indexOf(route) === i),
		print: all(site.out("print/index.html"), /<section class="pc-print-part" id="p-((?:guide|components)-[a-z]+)"/g).map((id) => id.replace("-", "/")),
		llms: listed("llms.txt"),
		copies: [...listed("guide/index.md"), ...listed("components/index.md")],
		full: all(site.out("llms-full.txt"), /^# (.*)$/gm),
		headings: all(site.out("llms.txt"), /^## (.*)$/gm),
	};
}

test.each([
	["the names of the files", "", ["guide/install", "guide/usage", "guide/faq", "components/aside", "components/tabs"]],
	[
		"nav",
		'nav: { guide: ["faq", { label: "Start", items: ["usage"] }, "..."], components: ["tabs"] }',
		["guide/faq", "guide/usage", "guide/install", "components/tabs", "components/aside"],
	],
])("the sidebar, ::pages, the page to print and llms.txt follow %s", async (_, config, expected) => {
	const { full, headings, ...found } = await orders(config);
	expect(found).toEqual({ sidebar: expected, pages: expected, print: expected, llms: expected, copies: expected });
	expect(headings).toEqual(["Guide", "Components"]);
	const titles = expected.map((path) => path.replace(/^.*\/(.)/, (_, first: string) => first.toUpperCase()));
	expect(full).toEqual(["Home", "Guide", ...titles.slice(0, 3), "Hidden", "Components", ...titles.slice(3)]);
});

test("llms.txt keeps the order of one sidebar, with pages between the folders", async () => {
	const site = testSite({
		"content/index.md": page("Hi.", "Home"),
		"content/01-install.md": page("Text.", "Install"),
		"content/02-guide/index.md": page("Text.", "Guide"),
		"content/02-guide/lamps.md": page("Text.", "Lamps"),
		"content/03-faq.md": page("Text.", "Faq"),
		"pancakemd.config.ts": 'export default { title: "Docs" };\n',
	});
	await site.build();
	expect(all(site.out("llms.txt"), /^(?:## |- \[)([^\]\n]*)/gm)).toEqual(["Home", "Install", "Guide", "Guide", "Lamps", "Docs", "Faq"]);
});
