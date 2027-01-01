import { mkdirSync, readdirSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { eventually, testSite } from "../support/site";

const PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>';

/** A repository as it comes from GitHub: a README, some docs, code, and nothing made for PancakeMD. */
const REPOSITORY = {
	".git/HEAD": "ref: refs/heads/trunk\n",
	".git/config": '[remote "origin"]\n\turl = git@github.com:acme/lantern.git\n',
	".git/refs/remotes/origin/HEAD": "ref: refs/remotes/origin/trunk\n",
	"README.md": "# Lantern\n\n![Logo](assets/logo.svg)\n\nRead [the guide](docs/guide.md), [the code](src/main.rs) or [the licence](LICENSE).\n",
	"assets/logo.svg": PIXEL,
	"src/main.rs": "fn main() {}\n",
	LICENSE: "MIT\n",
	"docs/guide.md": "# Guide\n\nBack to [the start](../README.md), or see [main.rs](../src/main.rs).\n\n![Logo](../assets/logo.svg)\n",
};

describe("a repository with a README and docs", () => {
	test("starts with the README, whose links lead to pages or to the code host", async () => {
		const site = testSite(REPOSITORY);
		expect((await site.build()).warnings).toEqual([]);
		const home = site.out("index.html");
		expect(home).toContain("<title>Lantern");
		expect(home).toContain('href="/guide/"');
		expect(home).toContain('href="https://github.com/acme/lantern/blob/trunk/src/main.rs"');
		expect(home).toContain('href="https://github.com/acme/lantern/blob/trunk/LICENSE"');
		const guide = site.out("guide/index.html");
		expect(guide).toContain('<a href="/">the start</a>');
		expect(guide).toContain('href="https://github.com/acme/lantern/blob/trunk/src/main.rs"');
	});

	test("publishes only the pictures from outside docs that a page shows", async () => {
		const site = testSite({ ...REPOSITORY, "assets/secret.svg": PIXEL });
		await site.build();
		expect(await site.read("dist/_files/assets/logo.svg")).toContain("<svg");
		expect(await Bun.file(join(site.root, "dist/_files/assets/secret.svg")).exists()).toBe(false);
	});

	test.skipIf(process.platform === "win32")("does not publish files that it only links to from elsewhere, nor those of git", async () => {
		const outside = testSite({ "secret.md": "# Private\n\nhunter2\n", "secret.txt": "hunter2\n" }).root;
		const codes = ['file="./link.txt"', 'file="../.git/config"', 'file="../src/main.rs"'].map((file) => `\`\`\`txt ${file}\n\`\`\`\n`);
		const site = testSite({ ...REPOSITORY, "docs/code.md": `# Code\n\n${codes.join("\n")}\n![](link.png) ![](../assets/link.png)\n` });
		for (const [name, target] of [["docs/link.md", "secret.md"], ["docs/link.txt", "secret.txt"], ["docs/link.png", "secret.txt"], ["assets/link.png", "secret.txt"]] as const) {
			symlinkSync(join(outside, target), join(site.root, name));
		}
		symlinkSync("guide.md", join(site.root, "docs/same.md"));
		await site.build();
		const files = readdirSync(join(site.root, "dist"), { recursive: true, encoding: "utf8" });
		const texts = files.filter((name) => statSync(join(site.root, "dist", name)).isFile()).map((name) => site.out(name));
		expect(texts.filter((text) => /hunter2|git@github/.test(text))).toEqual([]);
		expect(site.out("code/index.html")).toContain("main");
		expect(site.out("same/index.html")).toContain("the start</a>");
		const { url } = await site.dev();
		for (const path of ["/link.txt", "/link.png", "/_files/assets/link.png"]) {
			expect([path, (await fetch(new URL(path, url))).status]).toEqual([path, 404]);
		}
	});

	test("the dev server shows it too, follows the README and gives nothing else away", async () => {
		const site = testSite({ ...REPOSITORY, ".env": "SECRET=1" });
		const { url } = await site.dev();
		await eventually(url, "Read ");
		expect((await fetch(new URL("/_files/assets/logo.svg", url))).status).toBe(200);
		for (const path of ["/_files/.env", "/_files/src/main.rs", "/_files/%2e%2e/%2e%2e/package.json", "/_files/.git/config"]) {
			expect((await fetch(new URL(path, url))).status).toBe(404);
		}
		site.write("README.md", "# Lantern\n\nA new text.\n");
		await eventually(url, "A new text.");
	});

	test("an index in docs keeps its place, and a content folder stays as strict as it was", async () => {
		const own = testSite({ ...REPOSITORY, "docs/index.md": "# Docs\n\nOwn start.\n" });
		await own.build();
		expect(own.out("index.html")).toContain("Own start.");
		const made = testSite({ "README.md": "# Not this\n", "content/index.md": "# Made\n\nSee [code](../src/nothing.rs).\n" });
		expect((await made.build()).warnings).toHaveLength(1);
		expect(made.out("index.html")).not.toContain("Not this");
	});
});

describe("notes from an Obsidian vault", () => {
	test("become pages with working links, asides and parts of other notes", async () => {
		const site = testSite({
			"content/index.md": "Start with [[Deep note|the note]] or [[Deep note#A part]].\n\n> [!tip]- Folded\n> Inside\n\n%% not for readers %%\n\n![[Deep note#A part]]\n",
			"content/notes/Deep note.md": "# Deep note\n\n## A part\n\nText of the part.\n\n## Another\n\nOther text.\n",
		});
		mkdirSync(join(site.root, "content/.obsidian"));
		expect((await site.build()).warnings).toEqual([]);
		const home = site.out("index.html");
		expect(home).toContain('<a href="/notes/Deep-note/">the note</a>');
		expect(home).toContain('href="/notes/Deep-note/#a-part"');
		expect(home).toContain("Text of the part.");
		expect(home).not.toContain("Other text.");
		expect(home).not.toContain("not for readers");
		expect(home).toContain("Folded");
		expect(home).not.toContain("[!tip]");
	});
});

/** The links of the sidebar, with the groups they are in. */
function sidebar(html: string): string[] {
	const own = /<nav class="pc-sidebar"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
	const found = own.matchAll(/<a [^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>|<summary class="pc-nav-title">(.*?)<\/summary>/g);
	const plain = (text = "") => text.replace(/<svg.*?<\/svg>|<[^>]+>/g, "");
	return [...found].map(([, href, link, group]) => (group === undefined ? `${plain(link)} ${href}` : `> ${plain(group)}`));
}

describe("the order from another tool", () => {
	const BOOK = {
		"book.toml": '[book]\ntitle = "The Lamp Book"\n',
		"src/SUMMARY.md": "# Summary\n\n[Preface](preface.md)\n\n# Basics\n\n- [The `wick`](wick.md)\n  - [Oil](parts/oil.md)\n- [Later]()\n",
		"src/preface.md": "# Preface\n\nSee [oil](parts/oil.html).\n",
		"src/wick.md": "# Wicks\n\n```rust,ignore\nfn main() {}\n```\n",
		"src/parts/oil.md": "# About oil\n",
		"src/unused.md": "# Unused\n",
	};

	test("comes from the SUMMARY.md of mdBook", async () => {
		const site = testSite(BOOK);
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("wick/index.html");
		expect(page).toContain("The Lamp Book");
		expect(sidebar(page)).toEqual(["Preface /preface/", "> Basics", "The wick /wick/", "Oil /parts/oil/"]);
		expect(page).toMatch(/href="\/parts\/oil\/" rel="next"/);
		expect(site.out("index.html")).toContain("/preface/");
		expect(await Bun.file(join(site.root, "dist/SUMMARY/index.html")).exists()).toBe(false);
	});

	test("comes from _sidebar.md, which says where a page is missing", async () => {
		const site = testSite({
			"docs/README.md": "# Home\n",
			"docs/_sidebar.md": "- Start\n\n  - [Quick](quick.md 'Quick start')\n  - [Gone](gone.md)\n- [Site](https://example.com)\n",
			"docs/quick.md": "# Quick\n",
		});
		const { warnings } = await site.build();
		expect(warnings).toHaveLength(1);
		expect(JSON.stringify(warnings)).toContain("gone.md");
		expect(sidebar(site.out("quick/index.html"))).toEqual(["> Start", "Quick /quick/", "Site https://example.com"]);
	});

	test("comes from the nav of MkDocs, whose blocks work too", async () => {
		const site = testSite({
			"mkdocs.yml": "site_name: Lamp docs\nnav:\n  - Home: index.md\n  - Use:\n      - use/index.md\n      - Trim it: use/trim.md\nmarkdown_extensions:\n  - x: !!python/name:a.b\n",
			"docs/index.md": "# Welcome\n\n!!! tip \"Good to know\"\n\n    Inside\n",
			"docs/use/index.md": "# Using it\n",
			"docs/use/trim.md": "# Trim\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const home = site.out("index.html");
		expect(home).toContain("Lamp docs");
		expect(home).toContain("pc-aside-tip");
		expect(sidebar(home)).toEqual(["Home /", "Use /use/", "Trim it /use/trim/"]);
	});

	test("changes in dev when the file is saved", async () => {
		const site = testSite(BOOK);
		const { url } = await site.dev();
		await eventually(`${url}wick/`, "Oil");
		site.write("src/SUMMARY.md", "- [Wick only](wick.md)\n");
		expect(sidebar(await eventually(`${url}wick/`, "Wick only"))).toEqual(["Wick only /wick/"]);
	});

	test("an _index.md is the page of its folder", async () => {
		const site = testSite({
			"content/_index.md": "+++\ntitle = 'Lamps'\n+++\nHello\n",
			"content/oil/_index.md": "---\ntitle: Oil lamps\nweight: 2\n---\n\nAll about oil\n",
			"content/oil/fill.md": "---\ntitle: Fill: the easy way\n---\n\nBack to [oil](_index.md).\n",
		});
		const { warnings } = await site.build();
		expect(warnings).toHaveLength(1);
		expect(site.out("oil/index.html")).toContain("All about oil");
		expect(site.out("oil/fill/index.html")).toContain('<a href="/oil/">oil</a>');
		expect(site.out("oil/fill/index.html")).toContain("Fill: the easy way");
	});
});

describe("components of other tools", () => {
	const PAGE =
		'---\ntitle: Mix\n---\nimport Tabs from "@theme/Tabs";\n\n<Tabs>\n<TabItem value="mac" label="Mac">\n\nApple\n\n</TabItem>\n</Tabs>\n\n<Callout type="error">Stop</Callout>\n\n<Accordion title="More">Text</Accordion>\n\n<Steps>\n<Step title="First">One</Step>\n</Steps>\n';

	test("look like PancakeMD's own", async () => {
		const site = testSite({ "content/index.mdx": PAGE });
		expect((await site.build()).warnings).toEqual([]);
		const html = site.out("index.html");
		expect(html).toMatch(/role="tab"[^>]*>Mac</);
		expect(html).toContain("pc-aside-danger");
		expect(html).toContain("<h3>First</h3>One");
		expect(html).toContain('<details class="pc-details"');
	});

	test("give way to one of the site itself", async () => {
		const site = testSite({ "content/index.mdx": PAGE, "components/Callout.tsx": "export default (props) => <b class=\"mine\">{props.type}</b>;\n" });
		await site.build();
		expect(site.out("index.html")).toContain('<b class="mine">error</b>');
	});
});

describe("a Jupyter notebook", () => {
	const cells = [
		{ cell_type: "markdown", source: ["# Lamps\n", "\n", "All $n$ of them."] },
		{ cell_type: "code", source: "draw()", outputs: [{ output_type: "display_data", data: { "image/svg+xml": PIXEL } }] },
		{ cell_type: "code", source: "print(1)", outputs: [{ output_type: "stream", text: "one\n" }] },
	];
	const NOTEBOOK = JSON.stringify({ nbformat: 4, metadata: { language_info: { name: "python" } }, cells });

	test("is a page with code, results and pictures as files", async () => {
		const site = testSite({ "content/index.md": "# Home\n\nSee [lamps](work/01-lamps.ipynb).\n", "content/work/01-lamps.ipynb": NOTEBOOK });
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain('<a href="/work/lamps/">lamps</a>');
		const html = site.out("work/lamps/index.html");
		expect(html).toContain("<math");
		expect(html).toContain('class="pc-output" role="group" aria-label="Result"');
		const picture = /src="\/(_files\/notebook-\w+\.svg)"/.exec(html)?.[1] ?? "";
		expect(site.out(picture)).toBe(PIXEL);
		expect(site.out("work/lamps.md")).toContain("```text\none\n```");
	});

	test("changes in dev when it is saved", async () => {
		const site = testSite({ "content/index.ipynb": NOTEBOOK });
		const { url } = await site.dev();
		const html = await eventually(url, "All ");
		const picture = /src="(\/_files\/[^"]+)"/.exec(html)?.[1] ?? "";
		expect((await fetch(new URL(picture, url))).status).toBe(200);
		site.write("content/index.ipynb", NOTEBOOK.replace("All ", "Some "));
		await eventually(url, "Some ");
	});
});

describe("a repository with pages in many languages", () => {
	const list = "# Books\n\n- [A](books/one-en.md)\n- [B](books/one-ar.md)\n- [C](books/one-fr.md)\n- [D](books/two.md)\n- [E](books/three.md)\n- [Help](docs/help.md)\n";
	const files = {
		"README.md": list,
		"docs/help.md": "# Help\n",
		"books/one-en.md": "Text.\n",
		"books/one-ar.md": "هذا نص طويل باللغة العربية عن Python.\n",
		"books/one-fr.md": "- [Bezpečnost](#Bezpecnost)\n\n## Bezpečnost\n",
		"books/two.md": "# Two\n",
		"books/three.md": "# Three\n",
	};

	test("shows the folders its README is about, with titles and directions", async () => {
		const site = testSite(files);
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain('<a href="/books/one-ar/">B</a>');
		const arabic = site.out("books/one-ar/index.html");
		expect(arabic).toContain('<h1 lang="ar" dir="rtl">One (العربية)</h1>');
		expect(arabic).toContain('<div class="pc-content" lang="ar" dir="rtl" data-pc-ends>');
		expect(site.out("books/one-en/index.html")).toContain('<h1 lang="en">One (English)</h1>');
		expect(site.out("books/one-fr/index.html")).toContain('<a href="#bezpečnost">Bezpečnost</a>');
	});
});

describe("an export of Notion", () => {
	const [HANDBOOK, LEAVE, TASKS, LAMPS] = ["e1", "f8", "09", "1a"].map((end) => `${"0123456789abcdef".repeat(2).slice(2)}${end}`);
	const files = {
		[`Handbook ${HANDBOOK}.md`]: `# Handbook\n\n<aside>\n💡 Read this.\n\n</aside>\n\n[Leave](Handbook%20${HANDBOOK}/Leave%20${LEAVE}.md)\n\n[Tasks](Handbook%20${HANDBOOK}/Tasks%20${TASKS}.csv)\n`,
		[`Handbook ${HANDBOOK}/Leave ${LEAVE}.md`]: "# Leave\n\nOwner: Sam\nTags: HR\n\nText.\n",
		[`Handbook ${HANDBOOK}/Tasks ${TASKS}.csv`]: "Name,Status\nBuy lamps,Done\n",
		[`Handbook ${HANDBOOK}/Tasks ${TASKS}_all.csv`]: "Name,Status\nBuy lamps,Done\n",
		[`Handbook ${HANDBOOK}/Tasks ${TASKS}/Buy lamps ${LAMPS}.md`]: "# Buy lamps\n",
	};

	test("has short addresses, callouts, properties and databases", async () => {
		const site = testSite(files);
		expect((await site.build()).warnings).toEqual([]);
		const home = site.out("Handbook-efe1/index.html");
		expect(home).toContain('href="/Handbook-efe1/Leave-eff8/"');
		expect(home).toContain("pc-aside");
		expect(home).toContain('<a class="pc-nav-title" href="/Handbook-efe1/Tasks-ef09/">Tasks</a>');
		expect(site.out("Handbook-efe1/Leave-eff8/index.html")).toContain("<strong>Owner:</strong> Sam<br");
		expect(site.out("Handbook-efe1/Tasks-ef09/index.html")).toContain('<a href="/Handbook-efe1/Tasks-ef09/Buy-lamps-ef1a/">Buy lamps</a>');
	});
});

describe("a site of another tool below its own folder", () => {
	const pages = { "guide/start.md": "# Start\n\n[Setup](/api/Setup.html#a) [Use](/api/use)\n", "api/setup.md": "# Setup\n\n## A\n", "api/use.md": "# Use\n" };
	const inside = (folder: string) => Object.fromEntries(Object.entries(pages).map(([path, text]) => [`${folder}/${path}`, text]));

	test("takes the folder and title from VitePress", async () => {
		const site = testSite({ ...inside("src"), ".vitepress/config.ts": 'export default {\n\ttitle: "Lamps",\n\tsrcDir: "src",\n};\n', "README.md": "# Repo\n" });
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("guide/start/index.html")).toContain("<title>Start | Lamps</title>");
	});

	test("finds addresses from the root of that folder", async () => {
		const site = testSite({ ...inside("site/en"), "README.md": "# Repo\n" });
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("site/en/guide/start/index.html")).toContain('<a href="/site/en/api/setup/#a">Setup</a> <a href="/site/en/api/use/">Use</a>');
	});
});

describe("a wiki", () => {
	test("finds pictures by the end of their address, and pages below the name of a version", async () => {
		const site = testSite({
			"a.md": "# A\n\n![Map](/img/map.svg) and [B](/docs/{{version}}/b#own)\n",
			"b.md": "# B\n\n## Part { #own }\n",
			"static/img/map.svg": PIXEL,
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("a/index.html");
		expect(page).toContain('src="/static/img/map.svg"');
		expect(page).toContain('href="/b/#own"');
	});

	test("shows the files that MkDocs and VitePress take from elsewhere", async () => {
		const code = "import os\n# --8<-- [start:run]\nrun()\n# --8<-- [end:run]\n";
		const site = testSite({
			"mkdocs.yml": "site_name: Parts\n",
			"CONTRIBUTING.md": "Send a patch.\n",
			"code/run.py": code,
			"docs/index.md": '# Parts\n\n--8<-- "CONTRIBUTING.md"\n\n```py\n--8<-- "code/run.py:run"\n```\n\n<<< ../code/run.py#run{1} [Run]\n\n<!--@include: ./more.md{2,}-->\n',
			"docs/more.md": "Not this.\nBut this.\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("index.html");
		expect(page).toContain("Send a patch.");
		expect(page).toContain("But this.");
		expect(page).not.toContain("Not this.");
		expect(page).not.toContain("start:run");
		expect(page.match(/>run</g)).toHaveLength(2);
	});

	test("shows the heading of a page as its title, and keeps the longer one for search engines", async () => {
		const site = testSite({
			"package.json": '{ "name": "@lamp/monorepo" }',
			"a.md": "---\ntitle: Setup | Guide\n---\n\n<script setup>\nimport A from './A.vue'\n</script>\n\n# Setup\n\nText\n",
		});
		await site.build();
		const page = site.out("a/index.html");
		expect(page.match(/<h1/g)).toHaveLength(1);
		expect(page).toContain("<h1>Setup</h1>");
		expect(page).toMatch(/<title>Setup \| Guide/);
		expect(page).toContain("<span>Lamp</span>");
		expect(page).not.toContain("A.vue");
	});

	test("reads the tags of Hugo, with pictures from static and languages by their names", async () => {
		const start = '+++\ntitle = "Start"\nlayout = "docs"\n+++\n\n{{< alert title="Mind" >}}\nThe **step**.\n{{< /alert >}}\n\n{{< figure src="/images/map.svg" alt="Map" >}}\n\n[Use]({{< ref "/use" >}}) and `{{</* ref */>}}`\n';
		const site = testSite({
			"hugo.toml": 'title = "Lamp"\n',
			"static/images/map.svg": PIXEL,
			"content/en/_index.md": "# Lamp\n",
			"content/en/README.md": "# For writers\n",
			"content/en/start.md": start,
			"content/en/use.md": "# Use\n",
			"content/ja/_index.md": "# ランプ\n",
			"content/ja/a.md": "# A\n\n[Use](/ja/use/)\n",
			"content/nl/_index.md": "# Lamp\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("en/start/index.html");
		expect(page).toContain("The <strong>step</strong>.");
		expect(page).toContain('href="/en/use/"');
		expect(page).toContain("{{&lt; ref &gt;}}");
		expect(page).toMatch(/<img[^>]*map/);
		expect(page).toContain("日本語");
		expect(site.out("ja/a/index.html")).toContain('href="/en/use/"');
		expect(site.out("en/index.html")).not.toContain("For writers");
	});

	test("reads a book of Quarto, with links by name to other chapters", async () => {
		const site = testSite({
			"_quarto.yml": 'project:\n  type: book\nbook:\n  title: "Lamps in R"\n  chapters:\n    - index.qmd\n    - part: Use\n      chapters:\n        - plot.qmd\n        - data.qmd\n',
			"index.qmd": "# Welcome {.unnumbered}\n\nSee @sec-plot and @fig-map.\n",
			"plot.qmd": "# Plots {#sec-plot}\n\n```{r}\n#| label: fig-map\n#| echo: false\nplot(1)\n```\n\n::: {.callout-tip}\n## Mind\nThe **step**.\n:::\n",
			"data.qmd": "# Data\n\n{{< include _part.qmd >}}\n",
			"_part.qmd": "::: {.panel-tabset}\n## One\nFirst\n## Two\nSecond\n:::\n",
			"README.md": "# For writers\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("index.html");
		expect(page).toContain('<a href="/plot/#sec-plot">Plots</a>');
		expect(page).toContain('<a href="/plot/#fig-map">Figure</a>');
		expect(page).toMatch(/<title>Welcome \| Lamps in R|<title>Lamps in R/);
		expect(page.indexOf('href="/plot/"')).toBeLessThan(page.indexOf('href="/data/"'));
		expect(page).not.toContain("For writers");
		expect(site.out("plot/index.html")).toContain('id="fig-map"');
		expect(site.out("data/index.html")).toContain('role="tab"');
	});

	test("reads the documentation of a Python project that Sphinx builds with MyST", async () => {
		const site = testSite({
			"README.md": "# Repo\n",
			"docs/source/conf.py": 'project = "Lampy"\n',
			"docs/source/index.md": "# Lampy\n\n```{toctree}\n:caption: Learn\nzebra\nabout\n```\n",
			"docs/source/zebra.md": "(stripes)=\n# Zebra\n\n(tail)=\n## Its tail\n\n```{literalinclude} run.py\n:lines: 2-\n```\n",
			"docs/source/about.md": "# About\n\nSee {ref}`tail`, {ref}`this <stripes>`, {doc}`zebra` and [](tail).\n",
			"docs/source/run.py": "import lampy\nlampy.run()\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("about/index.html");
		expect(page).toContain('See <a href="/zebra/#tail">Its tail</a>, <a href="/zebra/">this</a>, <a href="/zebra/">Zebra</a> and <a href="/zebra/#tail">Its tail</a>.');
		expect(page).toContain("Learn");
		expect(page).toMatch(/<title>About \| Lampy/);
		expect(page.indexOf(">Zebra<")).toBeLessThan(page.lastIndexOf(">About<"));
		expect(site.out("zebra/index.html")).toContain("run");
		expect(site.out("zebra/index.html")).not.toContain("import");
	});

	test("reads a docset of DocFX", async () => {
		const site = testSite({
			"docset/docfx.json": "{}",
			"docset/toc.yml": "- name: Use it\n  href: guide/toc.yml\n- name: About\n  href: about.md\n",
			"docset/guide/toc.yml": "- name: Run\n  href: run.md\n",
			"docset/index.md": "# Lamps\n",
			"docset/about.md": "---\nuid: lamps.about\n---\n# About\n\n[!INCLUDE [note](~/includes/note.md)]\n",
			"docset/includes/note.md": "> [!NOTE]\n> Taken in.\n",
			"docset/guide/run.md": '# Run\n\n<xref:lamps.about>\n\n:::code language="csharp" source="../code/A.cs" id="main":::\n\n[!code-csharp[](~/code/A.cs?range=1)]\n',
			"docset/code/A.cs": "using Lamps;\n// <main>\nLamp.Run();\n// </main>\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("guide/run/index.html");
		expect(page).toContain('<a href="/about/">About</a>');
		expect(page).toContain("Use it");
		expect(page).toContain("Run");
		expect(page).not.toContain("&lt;main");
		expect(site.out("about/index.html")).toContain("Taken in.");
		expect(() => site.out("includes/note/index.html")).toThrow();
	});

	test("takes the order from the settings of Docusaurus, without running them", async () => {
		const site = testSite({
			"README.md": "# How to build this website\n",
			"docusaurus.config.ts": "export default {\n  title: 'Lampy',\n};\n",
			"sidebars.ts": [
				"import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';",
				"import { more } from './more';",
				"const apiItems = ['api/run', ...more];",
				"const sidebars: SidebarsConfig = {",
				"  docs: [",
				"    'zebra', // first",
				"    { type: 'category', label: 'All of it', link: { type: 'doc', id: 'about' }, items: apiItems },",
				"    { type: 'category', label: 'Made', items: [{ type: 'autogenerated', dirName: 'made' }] },",
				"    process.exit(1),",
				"  ],",
				"};",
				"export default sidebars;",
			].join("\n"),
			"more.ts": "export const more = ['api/stop'];\n",
			"docs/zebra.md": "---\nslug: /\n---\n# Zebra\n",
			"docs/about.mdx": 'import Part from "./_part.mdx";\n\n# About\n\n<Part />\n\n[Z](/docs/zebra) [Run](api/run.md)\n\n<Widget />\n',
			"docs/_part.mdx": "Taken in.\n",
			"docs/api/01-run.md": "---\nid: run\n---\n# Run it\n",
			"docs/api/halt.md": "---\nid: stop\n---\n# Stop it\n",
			"docs/made/one.md": "# One\n",
			"docs/made/two.md": "# Two\n",
		});
		const { warnings } = await site.build();
		expect(warnings).toEqual([expect.stringContaining("Widget")]);
		const page = site.out("about/index.html");
		const places = ["Zebra<", "All of it<", "Run it<", "Stop it<", "Made<", "One<", "Two<"].map((text) => page.indexOf(text));
		expect(places).toEqual([...places].sort((a, b) => a - b));
		expect(page).toContain("Taken in.");
		expect(page).toContain('<a href="/zebra/">Z</a>');
		expect(page).not.toContain("Widget");
		expect(site.out("index.html")).not.toContain("How to build");
	});

	test("takes the order from the settings of VitePress and Starlight", async () => {
		const pages = { "docs/guide/start.md": "# Start\n", "docs/guide/index.md": "# Guide\n", "docs/api/run.md": "# Run\n" };
		const vitepress = testSite({
			"docs/.vitepress/config.ts": [
				"export default defineConfig({",
				"  themeConfig: { nav: nav(), sidebar: { '/api/': api(), '/guide/': { base: '/guide/', items: [{ text: 'Go', link: 'start' }, { text: 'Why', link: '/' }] } } },",
				"});",
				"function api(): DefaultTheme.SidebarItem[] {",
				"  return [{ text: 'All <b>calls</b>', items: [{ text: 'Run!', link: '/api/run' }] }];",
				"}",
			].join("\n"),
			...pages,
		});
		expect((await vitepress.build()).warnings).toEqual([]);
		const page = vitepress.out("api/run/index.html");
		const places = [">Guide<", ">Go<", ">Why<", ">API<", "All calls", "Run!"].map((text) => page.indexOf(text));
		expect(places).toEqual([...places].sort((a, b) => a - b));
		expect(places).not.toContain(-1);

		const starlight = testSite({
			"astro.config.mjs": "export default defineConfig({ integrations: [starlight({ title: 'L', sidebar: [{ label: 'Calls', autogenerate: { directory: 'api' } }, 'guide/start'] })] });\n",
			...Object.fromEntries(Object.entries(pages).map(([file, text]) => [`src/content/${file}`, text])),
		});
		expect((await starlight.build()).warnings).toEqual([]);
		const other = starlight.out("api/run/index.html");
		expect(other.indexOf("Calls")).toBeGreaterThan(-1);
		expect(other.indexOf("Calls")).toBeLessThan(other.lastIndexOf(">Start<"));
	});

	test("reads the parts, fields and icons of Mintlify", async () => {
		const site = testSite({
			"docs.json": JSON.stringify({ name: "Lampy", navigation: { groups: [{ group: "Go", pages: ["index", "components/tree"] }] } }),
			"index.mdx": 'import Part from "/snippets/part.mdx"\n\n# Home\n\n<Part />\n\n[Tree](/components/index)\n\n<Card title="A" icon="gear" href="/components/tree">B</Card>\n\n<Card title="C" icon="no-such-thing">D</Card>\n',
			"components/index.mdx": "# Parts\n",
			"components/tree.mdx": '# Tree\n\n<Tree>\n  <Tree.Folder name="src">\n    <Tree.File name="lamp.ts" />\n  </Tree.Folder>\n</Tree>\n\n<ParamField path="size" type="number" required>How large.</ParamField>\n',
			"snippets/part.mdx": "Taken in.\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain("Taken in.");
		expect(site.out("index.html")).toContain('<a href="/components/">Tree</a>');
		const tree = site.out("components/tree/index.html");
		expect(tree).toContain("lamp.ts");
		expect(tree).toContain("size");
		expect(() => site.out("snippets/part/index.html")).toThrow();
	});

	test("reads a book of DocC, and the collections of Jekyll", async () => {
		const book = testSite({
			"README.md": "# Repo\n",
			"Lamp.docc/Lamp.md": "# Lamp\n\n@Metadata {\n  @TechnologyRoot\n}\n\n## Topics\n\n### Learn\n\n- <doc:Zebra>\n- <doc:About>\n",
			"Lamp.docc/Learn/Zebra.md": "# Zebra\n\n![A lamp](lamp)\n\n> Note: Mind the\n> step.\n",
			"Lamp.docc/Learn/About.md": "# About\n\nSee <doc:Zebra#The-Tail> --- or <doc:Zebra>.\n",
			"Lamp.docc/Assets/lamp@2x.svg": PIXEL,
			"Lamp.docc/Assets/lamp.svg": PIXEL,
		});
		expect((await book.build()).warnings).toEqual([expect.stringContaining("the-tail")]);
		const about = book.out("Learn/About/index.html");
		expect(about).toContain('or <a href="/Learn/Zebra/">Zebra</a>');
		expect(about).toContain("—");
		expect(about.indexOf(">Zebra<")).toBeLessThan(about.lastIndexOf(">About<"));
		expect(book.out("Learn/Zebra/index.html")).toContain("Mind the");
		expect(book.out("Learn/Zebra/index.html")).toContain('alt="A lamp"');

		const jekyll = testSite({
			"_config.yml": "title: Lamps\nsource: site\ncollections:\n  tools:\n    output: true\n  hidden:\n    output: false\n",
			"site/index.md": "# Lamps\n\n[Saw](/tools/saw/) [Post](/blog/2024/01/25/first/)\n",
			"site/_tools/saw.md": "# Saw\n",
			"site/_hidden/no.md": "# No\n",
			"site/_posts/2024-01-25-first.md": "# First\n",
		});
		expect((await jekyll.build()).warnings).toEqual([]);
		expect(jekyll.out("tools/saw/index.html")).toContain("Saw");
		expect(jekyll.out("index.html")).toMatch(/<a href="\/posts\/[^"]*first\/">Post</);
		expect(() => jekyll.out("hidden/no/index.html")).toThrow();
	});

	test("finds pages without the numbers in their names, shared texts, and pictures of the original of a translation", async () => {
		const site = testSite({
			"hugo.toml": "title = 'Lamps'\n",
			"content/en/_index.md": "# Lamps\n",
			"content/en/docs/01-basics/02-run.md": '# Run\n\n{{% include "note.md" %}}\n\n[Stop](/docs/basics/stop) [Stop](stop)\n\n```js {linenos=true,hl_lines=["1-2",3]}\na\nb\nc\n```\n',
			"content/en/docs/01-basics/03-stop.md": "# Stop\n\n![A](lamp.svg)\n",
			"content/en/docs/01-basics/lamp.svg": PIXEL,
			"content/en/docs/_includes/note.md": "Taken in.\n",
			"content/ja/docs/01-basics/03-stop.md": "# Tomeru\n\n![A](lamp.svg)\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("en/docs/basics/run/index.html");
		expect(page).toContain("Taken in.");
		expect(page).toContain('<p><a href="/en/docs/basics/stop/">Stop</a> <a href="/en/docs/basics/stop/">Stop</a></p>');
		expect(site.out("ja/docs/basics/stop/index.html")).toContain("en/docs/01-basics/lamp.svg");
	});

	test("leaves the components of a React project alone, and shows file trees of Nextra", async () => {
		const site = testSite({
			"package.json": '{ "name": "lamps", "dependencies": { "react": "19" } }',
			"components/Card.tsx": 'import Icon from "./icon.svg?svgr";\nexport default () => Icon;\n',
			"docs/index.mdx": '# Lamps\n\n<Card title="One" href="https://a.example">Text</Card>\n\n<FileTree>\n  <FileTree.Folder name="src">\n    <FileTree.File name="lamp.ts" />\n  </FileTree.Folder>\n</FileTree>\n',
		});
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain("One");
		expect(site.out("index.html")).toContain("lamp.ts");
	});

	test("turns the lists of Logseq into pages", async () => {
		const site = testSite({
			"logseq/config.edn": "{}",
			"pages/lamps.md": "title:: All lamps\n\n- Intro\n- ## Use\n\t- [[term/on]] and [[nothing]]\n\t- ```js\n\t  run()\n\t  ```\n",
			"pages/term___on.md": "- On\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("pages/lamps/index.html");
		expect(page).toContain("All lamps</h1>");
		expect(page).toMatch(/<a href="[^"]*">on<\/a> and nothing/);
	});

	test("opens at its page for newcomers, and a page beside its folder leads the group", async () => {
		const site = testSite({ "About.md": "# About\n", "Home.md": "# Hello\n", "Install.md": "# Install\n\n[Linux](/wiki/Install/linux)\n", "Install/Linux.md": "# Linux\n" });
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain("/Home/");
		expect(site.out("Home/index.html")).toContain('<a class="pc-nav-title" href="/Install/">Install</a>');
	});

	test("every address leads somewhere, whatever the files are called", async () => {
		// Windows does not allow a question mark in the name of a file.
		const why = process.platform === "win32" ? "why!" : "why?";
		const site = testSite({
			"docs/README.md": `# Odd\n\n[C#](C%23.md) [Why](sub%20dir/${encodeURIComponent(why)}.md) [All](100%25.md) [Loud](LOUD.MD) [In](part.md/in.md)\n`,
			"docs/C#.md": "# C sharp\n",
			"docs/C.md": "# C\n",
			"docs/100%.md": "# All\n",
			"docs/LOUD.MD": "# Loud\n",
			"docs/sub dir/README.md": "# Sub\n",
			[`docs/sub dir/${why}.md`]: "# Why\n",
			"docs/part.md/in.md": "# In\n",
			"docs/part.md.md": "# Part\n",
			"docs/part.md/日本 (1) & 'x'.md": "# Nihon\n",
			"docs/llms.txt.md": "# For machines\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const files = new Set([...new Bun.Glob("**/*").scanSync({ cwd: join(site.root, "dist"), dot: true })].map((file) => file.replaceAll("\\", "/")));
		const pages = [...files].filter((file) => file.endsWith("index.html"));
		expect(pages).toHaveLength(11);
		const unescaped = (text: string) => text.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
		const dead = pages.flatMap((page) => {
			const addresses = [...site.out(page).matchAll(/ (?:href|src)="(\/[^"#?]*)/g)].map(([, address = ""]) => decodeURIComponent(unescaped(address)).slice(1));
			return addresses.filter((address) => !files.has(address) && !files.has(`${address}index.html`)).map((address) => `${page}: ${address}`);
		});
		expect(dead).toEqual([]);
	});

	test("finds the pages of a site in the folder of its framework, and those of collections beside docs", async () => {
		const pages = Object.fromEntries(["a", "b", "c", "d"].map((name) => [`src/routes/(1)guide/(2)${name}.mdx`, `# ${name}\n`]));
		const solid = testSite({ ...pages, "README.md": "# Repo\n", "WRITING.md": "# How to write\n", "src/routes/(0)index.mdx": "# Lamps\n\n[a](/guide/a) <Shot src=\"lamp.svg\" alt=\"A lamp\" caption=\"Lit\" />\n", "src/routes/lamp.svg": PIXEL });
		await solid.build();
		expect(solid.out("index.html")).toContain('<a href="/guide/a/">a</a>');
		expect(solid.out("index.html")).toContain("<figcaption>Lit</figcaption>");
		const jekyll = testSite({
			"_config.yml": "collections:\n  articles:\n    output: true\n    permalink: /:path/\n",
			"docs/style.md": "# Style\n",
			"_articles/legal.md": "# Legal\n\n[Start](../start/)\n",
			"_articles/start.md": "# Start\n",
			"_articles/nl/legal.md": "# Recht\n\n[Start](../start/)\n",
			"_articles/nl/start.md": "# Begin\n",
		});
		expect((await jekyll.build()).warnings).toEqual([]);
		expect(jekyll.out("articles/nl/legal/index.html")).toContain('<a href="/articles/nl/start/">Start</a>');
		expect(jekyll.out("articles/legal/index.html")).toContain('<a href="/articles/start/">Start</a>');
	});

	test("fills in the values of a site from the settings of Jekyll and Eleventy", async () => {
		const site = testSite({
			"_config.yml": "title: Lamps\nversion: 2.5\nrepo:\n  code: https://code.example/lamps\nurl: https://old.example\n",
			"_data/team.yml": "lead: Ada\n",
			"index.md": "# Lamps\n\nVersion {{ site.version }} by {{site.data.team.lead}}, [code]({{ site.repo.code }}/tree) and {{ site.other }}.\n\n:::secondary\nAside.\n:::\n\nClosed by <script name>.\n\nThe end.\n",
		});
		expect((await site.build()).warnings).toEqual([]);
		const page = site.out("index.html");
		expect(page).toContain('<p>Version 2.5 by Ada, <a href="https://code.example/lamps/tree"');
		expect(page).toContain("{{ site.other }}");
		expect(page).toMatch(/pc-aside[^>]*note/);
		expect(page).toContain("Closed by &lt;script name");
		expect(page).toContain("<p>The end.</p>");
	});
});

test("the folder that is found anyway stays as understood when the config names it", async () => {
	const site = testSite({
		"pancakemd.config.json": '{ "title": "Lantern", "content": "docs" }',
		"docs/index.md": "# Home\n\n[Port](/guide/setup.html#server-open)\n",
		"docs/guide/setup.md": "# Setup\n\n## server.open\n\nText.\n",
	});
	expect((await site.build()).warnings).toEqual([]);
	expect(site.out("index.html")).toContain('href="/guide/setup/#server-open"');
});
