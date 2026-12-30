import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Migration, migrate } from "../../packages/pancakemd/src/commands/migrate";
import { build } from "pancakemd/api";
import { page, testSite } from "../support/site";

interface Moved extends Migration {
	read(file: string): string;
	has(file: string): boolean;
	codes: string[];
}

/** Moves a site made of these files, and checks that the old folder stays the same. */
async function moved(files: Record<string, string>): Promise<Moved> {
	const old = testSite(Object.fromEntries(Object.entries(files).map(([file, text]) => [`old/${file}`, text])));
	const list = () => readdirSync(join(old.root, "old"), { recursive: true }).sort();
	const before = list();
	const out = join(old.root, "new");
	const result = await migrate(join(old.root, "old"), out, { quiet: true });
	expect(list()).toEqual(before);
	for (const [file, text] of Object.entries(files)) {
		expect(await old.read(`old/${file}`)).toBe(text);
	}
	return {
		...result,
		codes: result.problems.map(({ code, message }) => `${code} ${message}`),
		read: (file) => readFileSync(join(out, file), "utf8"),
		has: (file) => existsSync(join(out, file)),
	};
}

const notesOf = ({ notes }: Migration) => [...notes.all.keys()].join("\n");

describe("from Docusaurus", () => {
	const config = `import { themes } from "prism-react-renderer";
export default async function () {
	return {
		title: "Lantern", tagline: "Lamps", url: "https://acme.dev", baseUrl: "/lantern/",
		presets: [["classic", { docs: { sidebarPath: "./sidebars.js" } }]],
		plugins: [["@docusaurus/plugin-client-redirects", { redirects: [{ from: ["/old", "/older"], to: "/docs/guide/apple/" }] }]],
		titleDelimiter: "|", headTags: [{ tagName: "link", attributes: { rel: "me", href: "https://a.dev" } }],
		themeConfig: { navbar: { logo: { src: "img/logo.svg" }, items: [{ label: "GitHub", href: "https://github.com/acme/lantern" }, { type: "docSidebar" }] }, prism: { theme: themes.github } },
	};
}`;

	test("config, sidebar, folders and addresses", async () => {
		const site = await moved({
			"docusaurus.config.js": config,
			"sidebars.js": `module.exports = { docs: ["intro", { type: "category", label: "First steps", items: ["guide/zebra", { type: "doc", id: "guide/apple", label: "An apple" }] }] };`,
			"static/img/logo.svg": "<svg/>",
			"docs/intro.md": "---\nid: intro\nslug: /\n---\n# Intro\n\n[Zebra](./guide/01-zebra.md#top)\n\n## Top\n",
			"docs/guide/01-zebra.md": "# Zebra\n\n## Top\n\n[Intro](../intro.md) ![Logo](@site/static/img/logo.svg)\n",
			"docs/guide/apple.md": "---\nsidebar_position: 9\nunlisted: true\n---\n# Apple\n",
			"docs/guide/forgotten.md": "---\nslug: lost\nhead:\n  - tag: meta\n    attrs: { name: a, content: b }\n---\n# Forgotten\n",
			"docs/_part.md": "Shared.\n",
			"blog/one.md": "# Post\n",
		});
		expect(JSON.parse(site.read("pancakemd.config.json"))).toEqual({
			$schema: "./node_modules/pancakemd/config.schema.json",
			title: "Lantern",
			description: "Lamps",
			site: "https://acme.dev",
			base: "/lantern/",
			logo: "img/logo.svg",
			links: [{ label: "GitHub", href: "https://github.com/acme/lantern" }],
			redirects: { "/old": "/docs/guide/apple/", "/older": "/docs/guide/apple/" },
			head: [{ link: { rel: "me", href: "https://a.dev" } }],
		});
		expect(site.codes).toEqual([]);
		expect(site.read("content/docs/index.md")).not.toContain("slug");
		expect(site.read("content/docs/guide/01-zebra.md")).toContain("[Intro](../index.md) ![Logo](/img/logo.svg)");
		expect(site.read("content/docs/guide/index.md")).toContain("title: First steps");
		expect(site.read("content/docs/guide/apple.md")).toContain("sidebarLabel: An apple");
		expect(site.read("content/docs/guide/forgotten.md")).toContain('head: [{"meta":{"name":"a","content":"b"}}]\nsidebar: false');
		expect(site.read("content/docs/guide/forgotten.md")).toContain('redirectFrom: "/docs/guide/lost/"');
		expect(site.has("content/docs/_part.md")).toBe(false);
		expect(notesOf(site)).toContain("Posts without a date");
		expect(site.read("content/blog/one.md")).toContain("# Post");
	});

	test("Markdown", async () => {
		const site = await moved({
			"docusaurus.config.js": "module.exports = { title: 'x' };",
			"docs/_part.mdx": "Shared **text**.\n",
			"docs/a.mdx": `---
sidebar_label: "Short: a"
sidebar_position: 2
---
import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";
import Part from "./_part.mdx";

# A

## Own id {/* #mine */}

:::note Read [this] first

Text

:::

:::::important
::::tip[Kept]
x
::::
:::::

<Part />

<Tabs groupId="os">
  <TabItem value="mac" label="macOS" default>

Mac

  </TabItem>
  <TabItem value="win">

Win

  </TabItem>
</Tabs>

<Admonition type="danger" title="Hot">
  Do not touch.
</Admonition>

<div className="box" style={{ backgroundColor: "red", marginTop: 4 }}>x</div>

Keep \`:::note Title\` and \`className=\`.

\`\`\`js title="a.js"
const a = 1;
// highlight-next-line
const b = 2;
// highlight-start
const c = 3;
const d = 4;
// highlight-end
\`\`\`

\`\`\`bash npm2yarn
npm install lantern
\`\`\`

\`\`\`md
:::note Title
\`\`\`
`,
		});
		const text = site.read("content/docs/a.mdx");
		expect(text).toContain('sidebarLabel: "Short: a"');
		expect(text).toContain("order: 2");
		expect(text).toContain("## Own id {#mine}");
		expect(text).toContain(":::note[Read \\[this\\] first]");
		expect(text).toContain(":::::info[Important]\n::::tip[Kept]");
		expect(text).toContain("Shared **text**.");
		expect(text).toContain('<Tabs syncKey="os">');
		expect(text).toContain('<Tab label="win">');
		expect(text).toContain(":::danger[Hot]\nDo not touch.\n:::");
		expect(text).toContain('<div class="box" style="background-color: red; margin-top: 4px">');
		expect(text).toContain("Keep `:::note Title` and `className=`.");
		expect(text).toContain('```js title="a.js" {2-4}\nconst a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n```');
		expect(text).toContain("```npm\nnpm install lantern");
		expect(text).toContain("```md\n:::note Title\n```");
		expect(site.codes).toEqual([]);
	});
});

test("from VitePress", async () => {
	const site = await moved({
		"docs/.vitepress/config.mts": `import { defineConfig } from "vitepress";
import { withMermaid } from "vitepress-plugin-mermaid";
export default withMermaid(defineConfig({ title: "V", description: "Fast", themeConfig: {
	logo: { light: "/l.svg", dark: "/d.svg" },
	socialLinks: [{ icon: "github", link: "https://github.com/a/b" }],
	sidebar: { "/guide/": [{ text: "Start", items: [{ text: "What?", link: "/guide/what" }] }, { text: "More", items: [{ text: "B", link: "/guide/b.html" }] }], "/api/": [{ text: "The API", items: [{ text: "One", link: "/api/one" }] }] },
} }));`,
		"docs/public/l.svg": "<svg/>",
		"docs/public/d.svg": "<svg/>",
		"docs/index.md": `---
layout: home
hero:
  name: V
  text: Fast docs
  tagline: Very fast
  actions:
    - theme: brand
      text: Start
      link: /guide/what
features:
  - title: Quick
    details: Yes
---
`,
		"docs/guide/what.md": `# What is it

::: warning Careful {open}
[B](./b.html#part) and [One](/api/one.html)
:::

::: details
Hidden
:::

::: code-group
\`\`\`js{1} [a.js]
a // [!code ++]
b
\`\`\`
\`\`\`ts:line-numbers=4 [b.ts]
b
\`\`\`
:::

<<< ../../src/x.js#part{1 js}

<!--@include: ../parts/hi.md-->

<Badge type="tip" text="new" /> {{ value }}

<script setup>
const value = 1;
</script>
`,
		"docs/guide/b.md": "# B\n\n## Part\n",
		"docs/api/one.md": "# One\n",
		"docs/parts/hi.md": "Hi from a part.\n",
		"src/x.js": "// #region part\nconst x = 1;\n// #endregion part\n",
	});
	const text = site.read("content/guide/what.md");
	expect(text).toContain(":::warning[Careful]{open}\n[B](./b.md#part) and [One](/api/one)\n:::");
	expect(text).toContain(":::details\n");
	expect(text).toContain('```js {1} title="a.js" ins={1}\na\nb\n```');
	expect(text).toContain('```ts showLineNumbers startLine=4 title="b.ts"');
	expect(text).toContain('```js file="../../snippets/src/x.js#part" {1}');
	expect(text).toContain("Hi from a part.");
	expect(text).toContain(":badge[new]{tone=tip}");
	expect(text).not.toContain("script");
	expect(text).toContain('sidebarLabel: "What?"');
	expect(site.read("content/index.md")).toBe(
		"---\nlayout: home\ntitle: Fast docs\ndescription: Very fast\n---\n\n[Start](/guide/what)\n\n:::cards\n- **Quick** — Yes\n:::\n",
	);
	expect(site.read("content/api/index.md")).toContain("title: The API");
	expect(JSON.parse(site.read("pancakemd.config.json")).nav).toEqual({ guide: [{ label: "Start", items: ["what"] }, { label: "More", items: ["b"] }] });
	expect(text).not.toContain("order:");
	expect(site.codes).toEqual([]);
});

test("from Starlight", async () => {
	const site = await moved({
		"astro.config.mjs": `import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
export default defineConfig({ site: "https://s.dev", integrations: [starlight({ title: "S", logo: { src: "./src/assets/logo.svg" },
	social: [{ icon: "github", label: "GitHub", href: "https://github.com/a/b" }],
	sidebar: [{ label: "Learn", items: [{ label: "Zed", slug: "learn/zed" }, "learn/abc"] }, { label: "Lookup", autogenerate: { directory: "ref" } }] })] });`,
		"src/assets/logo.svg": "<svg/>",
		"src/assets/pic.svg": "<svg/>",
		"src/content/docs/index.mdx": `---
title: Welcome
template: splash
hero:
  tagline: Hello
  actions:
    - text: Go
      link: /learn/zed/
---
import { Card, CardGrid } from "@astrojs/starlight/components";

<CardGrid>
	<Card title="One" icon="rocket">
		Text with a tip:

		:::tip
		Yes
		:::
	</Card>
	<Card title="Two">Short</Card>
</CardGrid>
`,
		"src/content/docs/learn/zed.mdx": `---
title: Zed
sidebar:
  label: Z
  badge:
    text: New
    variant: tip
---
import { Aside, FileTree, LinkCard, LinkButton, Tabs, TabItem } from "@astrojs/starlight/components";

<Aside type="caution" title="Hey">Watch out</Aside>

<FileTree>
- src/
  - a.ts
</FileTree>

<LinkCard title="Abc" href="/learn/abc/" description="Next one" />

<LinkButton href="/learn/abc/" variant="secondary">Read</LinkButton>

<Tabs><TabItem label="A" icon="star">a</TabItem></Tabs>

![Pic](../../../assets/pic.svg)
`,
		"src/content/docs/learn/abc.md": "---\ntitle: Abc\n---\nHi\n",
		"src/content/docs/ref/api.md": "---\ntitle: Api\n---\nHi\n",
	});
	const zed = site.read("content/learn/zed.mdx");
	expect(zed).toContain(":::caution[Hey]\nWatch out\n:::");
	expect(zed).toContain(":::files\n- src/\n  - a.ts\n:::");
	expect(zed).toContain(':::card[Abc]{href="/learn/abc/"}\nNext one\n:::');
	expect(zed).toContain(':button[Read]{href="/learn/abc/" quiet}');
	expect(zed).toContain("![Pic](/assets/pic.svg)");
	expect(zed).toContain("badge: New");
	expect(zed).not.toContain("sidebarLabel");
	expect(zed).not.toContain("import");
	expect(zed).toContain("order: 1");
	expect(site.has("content/assets/pic.svg")).toBe(true);
	const home = site.read("content/index.mdx");
	expect(home).toContain("[Go](/learn/zed/)");
	expect(home).toContain(":::::cards{cols=2}\n::::card[One]{icon=rocket}\nText with a tip:\n\n:::tip\nYes\n:::\n::::");
	expect(site.read("content/ref/index.md")).toContain("title: Lookup");
	expect(JSON.parse(site.read("pancakemd.config.json")).logo).toBe("assets/logo.svg");
	expect(site.codes).toEqual([]);
});

test("from MkDocs", async () => {
	const site = await moved({
		"mkdocs.yml": `site_name: M
site_url: https://m.dev/docs/
repo_url: https://github.com/a/m
theme:
  name: material
markdown_extensions:
  - pymdownx.snippets:
      base_path: parts
  - pymdownx.emoji:
      emoji_index: !!python/name:material.extensions.emoji.twemoji
plugins:
  - search
  - redirects:
      redirect_maps:
        old/page.md: setup/bar.md
nav:
  - Home: index.md
  - Setting up:
      - setup/zoo.md
      - Other name: setup/bar.md
  - setup/far/deep.md
`,
		"parts/hi.md": "Hi from a snippet.\n",
		"docs/index.md": "# M\n",
		"docs/setup/zoo.md": `# Zoo

!!! warning "Mind the \\"gap\\""
    First

    ??? question
        Inner \`code\`

        \`\`\` { .py title="a.py" linenums="3" hl_lines="1 2" }
        a = 1 # (1)!
        b = 2
        \`\`\`

        1.  A note

    Last

!!! note ""
    No title

=== "One"

    1

=== "Two"

    !!! tip
        2

After ++ctrl+k++ and :material-check: done.

--8<-- "hi.md"

## Title { #own }

[Start](bar.md){ .md-button .md-button--primary } and ![x](x.svg){ width="300" align=left }

\`\`\`md
!!! note
    Stays
\`\`\`
`,
		"docs/setup/x.svg": "<svg/>",
		"docs/setup/bar.md": "---\nstatus: new\n---\n# Bar\n",
		"docs/setup/far/deep.md": "# Deep\n",
	});
	const text = site.read("content/setup/zoo.md");
	expect(text).toContain("::::warning[");
	expect(text).toContain(":::details[Question]\nInner `code`");
	expect(text).toContain('```py title="a.py" {1,2} showLineNumbers startLine=3\na = 1 # (1)\nb = 2\n```');
	expect(text).toContain("Last\n::::");
	expect(text).toContain(":::note\nNo title\n:::");
	expect(text).toContain(":::::tabs\n:::tab[One]\n\n1\n:::\n\n::::tab[Two]\n\n:::tip\n2\n:::\n\n::::\n\n:::::");
	expect(text).toContain("After :kbd[Ctrl+K] and done.");
	expect(text).toContain("Hi from a snippet.");
	expect(text).toContain("## Title {#own}");
	expect(text).toContain(':button[Start]{href="bar.md"} and ![x](x.svg){width=300}');
	expect(text).toContain("```md\n!!! note\n    Stays\n```");
	expect(site.read("content/setup/bar.md")).toContain("badge: new");
	expect(site.read("content/setup/bar.md")).toContain("sidebarLabel: Other name");
	expect(JSON.parse(site.read("pancakemd.config.json"))).toMatchObject({ title: "M", site: "https://m.dev", base: "/docs/", redirects: { "/old/page/": "/setup/bar/" } });
	expect(site.codes).toEqual([]);
});

test("a flat site keeps its groups and order", async () => {
	const site = await moved({
		"mkdocs.yml": "site_name: Flat\nnav:\n  - index.md\n  - Basics:\n      - usage.md\n      - install.md\n  - More:\n      - deep/a.md\n      - faq.md\n",
		"docs/index.md": "# Flat\n",
		"docs/install.md": "# Install\n",
		"docs/usage.md": "# Usage\n",
		"docs/faq.md": "# FAQ\n",
		"docs/deep/a.md": "# A\n",
	});
	expect(JSON.parse(site.read("pancakemd.config.json")).nav).toEqual([
		"index",
		{ label: "Basics", items: ["usage", "install"] },
		{ label: "More", items: ["deep/a", "faq"] },
	]);
	expect(site.codes).toEqual([]);
	const ordered = await moved({
		"mkdocs.yml": "site_name: Flat\nnav: [index.md, usage.md, install.md]\n",
		"docs/index.md": "# Flat\n",
		"docs/install.md": "# Install\n",
		"docs/usage.md": "# Usage\n",
	});
	expect(ordered.read("content/usage.md")).toContain("order: 1");
	await build(ordered.out, { quiet: true, workers: 1 });
	const labels = [...ordered.read("dist/install/index.html").matchAll(/<a[^>]*href="\/(?:usage|install)\/"/g)];
	expect(labels[0]?.[0]).toContain("/usage/");
	expect(notesOf(ordered)).toBe("");
});

test("explains what it cannot do", async () => {
	const project = testSite({ "plain/index.md": page("x"), "outer/website/docusaurus.config.js": "", "mk/mkdocs.yml": "site_name: x", "mk/docs/index.md": "# x", "full/a.txt": "" });
	const at = (name: string) => join(project.root, name);
	const failure = (from: string, to?: string) => migrate(at(from), to && at(to), { quiet: true }).then(() => "", (error: Error) => error.message);
	expect(await failure("plain")).toContain("is not a site of");
	expect(await failure("outer")).toContain("website?");
	expect(await failure("nothing")).toContain("There is no folder");
	expect(await failure("mk", "full")).toContain("not empty");
	expect(await failure("mk", "mk/docs/new")).toContain("a folder of its own");
	expect(await failure("mk")).toBe("");
	expect(existsSync(at("mk-pancakemd/content/index.md"))).toBe(true);
});

test("numbered pages keep their old address, except from Docusaurus, which never showed the number", async () => {
	const pages = { "docs/index.md": "# Home\n", "docs/01-guide/02-setup.md": "# Setup\n", "docs/01-guide/index.md": "# Guide\n", "docs/2024-notes.md": "# Notes\n" };
	const site = await moved({ ...pages, "docs/.vitepress/config.mts": 'export default { title: "V" };' });
	expect(site.read("content/01-guide/02-setup.md")).toContain('redirectFrom: "/01-guide/02-setup/"');
	expect(site.read("content/01-guide/index.md")).toContain('redirectFrom: "/01-guide/"');
	expect(site.read("content/2024-notes.md")).not.toContain("redirectFrom");
	const docusaurus = await moved({ ...pages, "docusaurus.config.js": 'module.exports = { title: "D" };' });
	expect(docusaurus.read("content/docs/01-guide/02-setup.md")).not.toContain("redirectFrom");
});

describe("what large sites have", () => {
	test("Docusaurus: a blog, a second set of docs, translations and slugs", async () => {
		const site = await moved({
			"docusaurus.config.ts": `import { shared } from "some-package";
import more from "some-package/more";
export default {
	title: "Lantern", titles: [...shared, ...more.list],
	i18n: { defaultLocale: "en", locales: ["en", "nl"] },
	presets: [["classic", { docs: { sidebarPath: "./sidebars.js" }, blog: { path: "news", routeBasePath: "news" } }]],
	plugins: [["content-docs", { id: "people", path: "people", routeBasePath: "people", sidebarPath: "./people.js" }]],
};`,
			"sidebars.js": `export default { docs: ["welcome", { type: "category", label: "Do", items: ["guide/b", "deep/tool/tool"] }, { type: "category", label: "More", items: ["guide/a"] }] };`,
			"people.js": `export default { people: ["team", "help"] };`,
			"docs/welcome.md": "---\nslug: /\n---\n# Welcome\n\n[Team](/people/team) [News](/news/2026/03/04/plain) [Named](/news/named) [Items](/docs/short/a) [Top](guide/b.md) [Root](/guide/b.md)\n",
			"docs/guide/a.md": "---\nslug: /short/a\n---\n# A\n\n[From the top](guide/b.md#sub) [Help](../../people/2-help.md)\n",
			"docs/guide/b.md": "# B\n\n## Sub\n",
			"docs/deep/tool/tool.md": "# Tool\n\n```mdx-code-block\n<details id=\"why\">\n<summary>Why?</summary>\n```\n\nBecause.\n\n```mdx-code-block\n</details>\n```\n\n````md\n```mdx-code-block\nshown\n```\n````\n\n[Why](#why)\n",
			"people/1-team.md": "# Team\n",
			"people/2-help.md": "# Help\n\n[A](/docs/short/a#a)\n",
			"news/authors.yml": "ada:\n  name: Ada Lovelace\n  title: Engineer\n  image_url: https://a.dev/ada.png\n",
			"news/2026-03-04-plain.md": "---\ntitle: Plain\nauthors: ada\n---\n\nFirst.\n\n<!-- truncate -->\n\nMore.\n",
			"news/2026/05-06-named/index.mdx": "---\ntitle: Named\nslug: named\nimage: ./lamp.svg\nauthors:\n  - name: Guest\n    url: https://b.dev\ntags: [x]\n---\n\n![Lamp](./lamp.svg) [Plain](../../2026-03-04-plain.md)\n",
			"news/2026/05-06-named/lamp.svg": "<svg/>",
			"i18n/nl/docusaurus-plugin-content-docs/current/guide/b.md": "# B in het Nederlands\n\n## Sub\n",
			"i18n/nl/code.json": "{}",
		});
		const config = JSON.parse(site.read("pancakemd.config.json"));
		expect(config.title).toBe("Lantern");
		expect(config.languages).toEqual(["en", "nl"]);
		expect(site.codes).toEqual([]);
		expect(site.read("content/docs/index.md")).toContain("[Items](/docs/guide/a/) [Top](guide/b.md) [Root](./guide/b.md)");
		expect(site.read("content/docs/index.md")).toContain("[News](/news/plain/) [Named](/news/named)");
		expect(site.read("content/docs/guide/a.md")).toContain("[From the top](./b.md#sub) [Help](../../people/2-help.md)");
		expect(site.read("content/people/2-help.md")).toContain("[A](/docs/guide/a/#a)");
		expect(site.read("content/news/index.md")).toContain("::posts");
		expect(site.read("content/news/plain.md")).toContain('redirectFrom: "/news/2026/03/04/plain/"');
		expect(site.read("content/news/plain.md")).toContain("First.\n\n<!-- truncate -->\n\nMore.");
		expect(site.read("content/news/named.mdx")).toContain("![Lamp](2026/05-06-named/lamp.svg) [Plain](./plain.md)");
		expect(site.read("content/news/named.mdx")).toContain('authors: ["Guest"]');
		expect(site.read("content/data/authors.yml")).toBe('ada:\n  name: "Ada Lovelace"\n  title: "Engineer"\n  image: "https://a.dev/ada.png"\n');
		expect(site.has("content/nl/docs/guide/b.md")).toBe(true);
		const text = site.read(site.has("content/docs/deep/tool/tool.md") ? "content/docs/deep/tool/tool.md" : "content/docs/deep/tool/index.md");
		expect(text).toContain('<details id="why">\n<summary>Why?</summary>\n\nBecause.\n\n</details>');
		expect(text).toContain("````md\n```mdx-code-block\nshown\n```\n````");
	});

	test("VitePress: anchors, and languages on other sites", async () => {
		const site = await moved({
			".vitepress/config.ts": `export default { title: "Lantern", locales: { root: { label: "English" }, ja: { label: "日本語", link: "https://ja.acme.dev" } } };`,
			"index.md": "# Home\n\n[1](/options#build-assetslimit) [2](./options.md#_2-0-is-here) [3](/options#on-event-cb) [4](/options#mine) [5](/options#same-1)\n",
			"options.md": "# Options\n\n## build.assetsLimit\n\n## 2.0 is here\n\n## `on(event, cb)` <Badge text=\"new\" />\n\n## Own.name {#mine}\n\n## Same\n\n## Same\n\n```md\n## not.this\n```\n",
		});
		expect(site.codes).toEqual([]);
		expect(JSON.parse(site.read("pancakemd.config.json")).languages).toBeUndefined();
		expect(notesOf(site)).toBe("");
		const options = site.read("content/options.md");
		expect(options).toContain("## build.assetsLimit {#build-assetslimit}");
		expect(options).toContain("## Same\n\n## Same\n");
		expect(options).toContain("## not.this\n");
	});

	test("Starlight: translations, aliases and icons", async () => {
		const site = await moved({
			"astro.config.mjs": `import starlight from "@astrojs/starlight";
export default { integrations: [starlight({ title: "Lantern", logo: { src: "./src/assets/lamp.svg", replacesTitle: true }, locales: { root: { label: "English", lang: "en" }, "pt-br": { label: "Português", lang: "pt-BR" } }, sidebar: ["zebra", "apple"] })] };`,
			"src/assets/lamp.svg": "<svg/>",
			"src/content/docs/index.mdx": "---\ntitle: Home\n---\n\n![Lamp](~/assets/lamp.svg)\n\n<Card title=\"A\" icon=\"open-book\">\n\nText.\n\n</Card>\n\n<Icon name=\"starlight\" /> <Icon name=\"information\" />\n\n<Fragment slot=\"a\">\n\nInside.\n\n</Fragment>\n",
			"src/content/docs/zebra.md": "---\ntitle: Zebra\n---\n\n```mdoc\n{% note %}\n```\n",
			"src/content/docs/apple.md": "---\ntitle: Apple\n---\n\nText.\n",
			"src/content/docs/pt-br/zebra.md": "---\ntitle: Zebra\n---\n\n[Apple](/pt-br/apple/)\n",
		});
		expect(site.codes).toEqual([]);
		expect(JSON.parse(site.read("pancakemd.config.json")).languages).toEqual(["en", "pt-br"]);
		expect(JSON.parse(site.read("pancakemd.config.json")).logo).toEqual({ light: "assets/lamp.svg", dark: "assets/lamp.svg", replacesTitle: true });
		expect(site.read("content/pt-br/zebra.md")).toContain("order: 1");
		expect(site.read("content/index.mdx")).toContain("![Lamp](/assets/lamp.svg)");
		expect(site.read("content/index.mdx")).toContain(":::card[A]{icon=book-open}");
		expect(site.read("content/index.mdx")).toContain(":icon[info]");
		expect(site.read("content/index.mdx")).toMatch(/Inside\.\s*$/);
	});

	test("MkDocs: the blog of Material and its anchors", async () => {
		const site = await moved({
			"mkdocs.yml": "site_name: Lantern\nplugins:\n  - search\n  - blog\nnav:\n  - Home: index.md\n  - Guide: guide.md\n  - Blog:\n    - blog/index.md\n",
			"docs/index.md": "# Home\n\n[1](guide.md#caret-mark-tilde) [2](guide.md#9.7.0) [3](guide.md#same_1)\n",
			"docs/guide.md": "---\nsearch:\n  boost: 2\n---\n# Guide\n\n## Caret, mark & tilde\n\n## 9.7.0 <small>May</small> { id=\"9.7.0\" }\n\n## Same\n\n## Same\n\n### <!-- md:setting config.blog_dir -->\n\n<!-- md:version 9.2.0 --> See [the folder][config.blog_dir].\n",
			"docs/blog/index.md": "# Blog\n",
			"docs/blog/.authors.yml": "authors:\n  ada:\n    name: Ada\n    description: Engineer\n    avatar: https://a.dev/ada.png\n",
			"docs/blog/posts/dusk.md": "---\ndate:\n  created: 2026-05-06\nauthors: [ada]\ncategories: [Lamps]\nlinks:\n  - guide.md\n---\n# Lamps at dusk\n\nFirst.\n\n<!-- more -->\n\n[Guide](../../guide.md)\n",
		});
		expect(site.codes).toEqual([]);
		expect(site.read("content/guide.md")).toContain("boost: 2");
		expect(site.read("content/guide.md")).toContain("### `blog_dir` {#config.blog_dir}");
		expect(site.read("content/guide.md")).toContain("[config.blog_dir]: #config.blog_dir");
		const post = site.read("content/blog/posts/dusk.md");
		expect(post).toContain('redirectFrom: "/blog/2026/05/06/lamps-at-dusk/"');
		expect(post).toContain('tags: ["Lamps"]');
		expect(post).not.toMatch(/links:|more|categories|sidebar/);
		expect(site.read("content/blog/index.md")).toContain("::posts");
		expect(site.read("content/data/authors.yml")).toContain("image:");
		expect(site.has("content/blog/.authors.yml")).toBe(false);
	});
});
