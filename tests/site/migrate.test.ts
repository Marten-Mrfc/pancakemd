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

describe("from tools whose pages PancakeMD can read", () => {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg"/>`;

	test("Mintlify: components, snippets, sidebar, colours and redirects", async () => {
		const site = await moved({
			"docs.json": JSON.stringify({
				name: "Lantern",
				colors: { primary: "#16a34a", light: "#07c983" },
				favicon: "/favicon.svg",
				logo: { light: "/logo/light.svg", dark: "/logo/dark.svg" },
				navigation: { tabs: [{ tab: "Guides", groups: [{ group: "Start", pages: ["index", "quickstart"] }, { group: "Basics", pages: ["basics/code"] }] }, { tab: "API", openapi: "api/openapi.json" }] },
				navbar: { primary: { label: "Dashboard", href: "https://app.acme.dev" } },
				footer: { socials: { github: "https://github.com/acme/lantern" } },
				redirects: [{ source: "/old", destination: "/quickstart" }, { source: "/v1/:slug*", destination: "/:slug*" }],
			}),
			"README.md": "# About the repository",
			"favicon.svg": svg,
			"logo/light.svg": svg,
			"logo/dark.svg": svg,
			"images/a.svg": svg,
			"images/b.svg": svg,
			"snippets/shared.mdx": "Shared <Icon icon=\"flag\" /> text.",
			"api/openapi.json": JSON.stringify({ openapi: "3.0.0", info: { title: "API", version: "1" }, paths: { "/lamps": { get: { summary: "List lamps", responses: { 200: { description: "ok" } } } } } }),
			"index.mdx": `---\ntitle: Welcome\nsidebarTitle: Hello\nmode: wide\n---\nimport Shared from "/snippets/shared.mdx";\n\n<Shared />\n\n<Frame caption="A lamp">\n  <img className="block dark:hidden" src="/images/a.svg" alt="Lamp" />\n  <img className="hidden dark:block" src="/images/b.svg" alt="Lamp" />\n</Frame>\n\n<CardGroup cols={2}>\n  <Card title="Start" icon="rocket" href="/quickstart">\n    Go **now**.\n  </Card>\n</CardGroup>`,
			"quickstart.mdx": `---\ntitle: Start\n---\n\n<Steps>\n  <Step title="Install">\n    Run this:\n\n    \`\`\`bash\n    npm i\n      lamp\n    \`\`\`\n  </Step>\n  <Step title="Light it">\n    <Note>Hot</Note>\n  </Step>\n</Steps>\n\n<CodeGroup>\n\n\`\`\`js one.js {1}\na();\n\`\`\`\n\n\`\`\`py two.py\nb()\n\`\`\`\n\n</CodeGroup>\n\n<ParamField query="limit" type="number" default="10" required>\n  How many.\n</ParamField>\n\n<AccordionGroup>\n  <Accordion title="Why?">\n    Because.\n  </Accordion>\n</AccordionGroup>`,
			"basics/code.mdx": "---\ntitle: Code\n---\n\n[Start](../quickstart)",
		});
		expect(site.codes).toEqual([]);
		expect(site.pages).toBe(4);
		expect(site.has("content/README.md")).toBe(false);
		expect(site.read("content/_snippets/shared.mdx")).toBe("Shared :icon[flag] text.\n");
		const index = site.read("content/index.mdx");
		expect(index).toStartWith('---\ntitle: Welcome\nsidebarLabel: Hello\n---\n\n::include{file="/_snippets/shared.mdx"}');
		expect(index).toContain('![Lamp](/images/a.svg "A lamp"){dark=/images/b.svg}');
		expect(index).toContain('::::cards{cols=2}\n:::card[Start]{href="/quickstart" icon=rocket}\nGo **now**.\n:::\n::::');
		const start = site.read("content/quickstart.mdx");
		expect(start).toContain(":::\n\n");
		expect(start).toContain("## Install\n\nRun this:\n\n```bash\nnpm i\n  lamp\n```\n\n## Light it\n\n:::note\nHot\n:::");
		expect(start).toContain(':::code-group\n```js title="one.js" {1}\na();\n```');
		expect(start).toContain('<Field name="limit" type="number" default="10" required>\n\nHow many.\n\n</Field>');
		expect(start).toContain(":::details[Why?]\nBecause.\n:::");
		const config = JSON.parse(site.read("pancakemd.config.json"));
		expect(config.nav).toEqual([{ label: "Start", items: ["index", "quickstart"] }, { label: "Basics", items: ["basics/code"] }]);
		expect(config.redirects).toEqual({ "/old": "/quickstart" });
		expect(config.links.map(({ label }: { label: string }) => label)).toEqual(["Dashboard", "GitHub"]);
		expect(site.read("components/brand.css")).toContain("--pc-accent: light-dark(#16a34a, #07c983);");
		expect(notesOf(site)).toContain("/v1/:slug*");
		const { pages } = await build(site.out, { quiet: true });
		expect(pages).toBeGreaterThan(4);
	});

	test("Mintlify in two languages: one sidebar, and the translation in its folder", async () => {
		const pages = (folder: string) => [{ group: "Start", pages: [`${folder}index`, `${folder}guide/b`, `${folder}guide/a`] }];
		const site = await moved({
			"docs.json": JSON.stringify({ name: "Lantern", navigation: { languages: [{ language: "nl", groups: pages("nl/") }, { language: "en", default: true, groups: pages("") }] } }),
			...Object.fromEntries(["", "nl/"].flatMap((folder) => ["index", "guide/a", "guide/b"].map((name) => [`${folder}${name}.mdx`, `---\ntitle: ${name} ${folder}\n---\n\nText`]))),
		});
		expect(site.codes).toEqual([]);
		const config = JSON.parse(site.read("pancakemd.config.json"));
		expect(config.languages).toEqual(["en", "nl"]);
		expect(JSON.stringify(config.nav)).not.toContain("nl/");
		await build(site.out, { quiet: true });
		expect(site.read("dist/nl/guide/a/index.html")).toContain('lang="nl"');
	});

	test("components in tables and headings stay on their line, and a snippet can be a command", async () => {
		const site = await moved({
			"docs.json": JSON.stringify({ name: "Lantern", navigation: { groups: [{ group: "Start", pages: ["index"] }] } }),
			"index.mdx": [
				"---\ntitle: Start\n---",
				"| Lamp | Dims | Blinks |\n| --- | --- | --- |\n| One | <Check>Yes</Check> | <Cross /> |\n| Two | <Check size={18} /> | <Callout type=\"warn\">Slowly</Callout> |",
				'## Parts <Note type="warning">Deprecated</Note>',
				'<Note type="warning">\n  Hot.\n</Note>',
				'<Snippet text="npm i lamp" />',
				"1. Go:\n\n   <Snippet text={['cd lamp', \"npm start\"]} dark />",
			].join("\n\n"),
		});
		expect(site.codes).toEqual([]);
		const page = site.read("content/index.mdx");
		expect(page).toContain("| One | :badge[Yes]{tone=success} | ✗ |\n| Two | ✓ | :badge[Slowly]{tone=warning} |");
		expect(page).toContain("## Parts :badge[Deprecated]{tone=warning}\n\n:::warning\nHot.\n:::\n\n```bash\nnpm i lamp\n```");
		expect(page).toContain("1. Go:\n\n   ```bash\n   cd lamp\n   npm start\n   ```");
	});

	test("GitBook: blocks, hidden folder with pictures and groups", async () => {
		const site = await moved({
			".gitbook.yaml": "redirects:\n  old/page: guide/install.md\n",
			"SUMMARY.md": "# Table of contents\n\n* [Welcome](README.md)\n\n## Use it\n\n* [Install](guide/install.md)\n  * [On Linux](guide/linux.md)\n* [Site](https://acme.dev)\n",
			"README.md": '---\ncover: .gitbook/assets/a (1).png\n---\n\n# Lantern\n\n{% hint style="info" %}\nRead **this**.\n{% endhint %}\n\n{% content-ref url="guide/install.md" %}\n[install.md](guide/install.md)\n{% endcontent-ref %}\n\n![A](<.gitbook/assets/a (1).png>)\n\n<figure><img src=".gitbook/assets/b.png" alt="B"><figcaption><p>Cap</p></figcaption></figure>\n',
			".gitbook/assets/a (1).png": "x",
			".gitbook/assets/b.png": "x",
			"guide/install.md": '# Install\n\n{% stepper %}\n{% step %}\n## One\n\nDo it.\n{% endstep %}\n{% endstepper %}\n\n{% code title="a.js" %}\n```javascript\na()\n```\n{% endcode %}\n',
			"guide/linux.md": "# On Linux\n\nText\n",
		});
		expect(site.codes).toEqual([]);
		const home = site.read("content/README.md");
		expect(home).toContain(":::info\nRead **this**.\n:::\n\n[Install](guide/install.md)");
		expect(home).toContain("(<./assets/a%20(1).png>)");
		expect(home).toContain('![B](./assets/b.png "Cap")');
		expect(site.has("content/assets/a (1).png")).toBe(true);
		expect(site.read("content/guide/install.md")).toContain(":::steps\n\n## One\n\nDo it.\n\n:::");
		expect(site.read("content/guide/install.md")).toContain('```javascript title="a.js"');
		const config = JSON.parse(site.read("pancakemd.config.json"));
		expect(config.redirects).toEqual({ "/old/page": "/guide/install" });
		expect(config.nav.guide).toEqual([{ label: "Install", items: ["install", "linux"] }, { label: "Site", href: "https://acme.dev" }]);
	});

	test("mdBook: order, code from files and addresses in .html", async () => {
		const site = await moved({
			"book.toml": '[book]\ntitle = "Lantern"\n\n[output.html.redirect]\n"/old.html" = "guide/install.html"\n',
			"src/SUMMARY.md": "# Summary\n\n[Preface](preface.md)\n\n# Guide\n\n- [Install](guide/install.md)\n",
			"src/preface.md": "# Preface\n\nSee [install](guide/install.html).\n",
			"src/guide/install.md": "# Install\n\n```rust,ignore\n# fn main() {\nlet a = 1;\n# }\n```\n\n```rust\n{{#include ../../listings/a.rs}}\n```\n",
			"listings/a.rs": "fn a() {}\n",
		});
		expect(site.codes).toEqual([]);
		expect(site.read("content/preface.md")).toContain("[install](./guide/install.md)");
		expect(site.read("content/guide/install.md")).toContain('```rust\nlet a = 1;\n```\n\n```rust file="../../snippets/listings/a.rs"');
		await build(site.out, { quiet: true });
		expect(site.read("dist/guide/install.html")).toContain("url=/guide/install/");
		expect(site.read("dist/old.html")).toContain("url=/guide/install/");
		expect(site.read("dist/_redirects")).toContain("/guide/install.html /guide/install/ 301\n");
	});

	test("Nextra and Fumadocs: order from their own files, tabs by position and trees of files", async () => {
		const nextra = await moved({
			"package.json": '{ "dependencies": { "nextra": "4" } }',
			"next.config.mjs": 'export default { async redirects() { return [{ source: "/old", destination: "/guide/install", permanent: true }] } };',
			"content/_meta.js": 'export default { index: "Introduction", guide: "User guide", "-- more": { type: "separator", title: "More" }, about: { title: "About us" }, site: { title: "Site", href: "https://acme.dev" }, secret: { display: "hidden" } };',
			"content/index.mdx": '# Lantern\n\n<Tabs items={["npm", "yarn"]}>\n  <Tabs.Tab>npm i</Tabs.Tab>\n  <Tabs.Tab>yarn add</Tabs.Tab>\n</Tabs>\n\n<FileTree>\n  <FileTree.Folder name="content" defaultOpen>\n    <FileTree.File name="index.mdx" />\n  </FileTree.Folder>\n  <FileTree.File name="a.js" />\n</FileTree>\n\n<Cards>\n  <Cards.Card title="Install" href="/guide/install" />\n</Cards>',
			"content/guide/_meta.js": 'export default { tune: "", install: "Install it" };',
			"content/guide/install.mdx": '# Install\n\n```js filename="a.js" {1} copy\na()\n```',
			"content/guide/tune.mdx": "# Tune\n\nx",
			"content/about.mdx": "# About\n\nx",
			"content/secret.mdx": "# Secret\n\nx",
			"public/a.png": "x",
		});
		expect(nextra.codes).toEqual([]);
		const config = JSON.parse(nextra.read("pancakemd.config.json"));
		expect(config.nav).toEqual(["index", { label: "User guide", items: ["guide/tune", "guide/install"] }, { label: "More", items: ["about", { label: "Site", href: "https://acme.dev" }] }]);
		expect(config.redirects).toEqual({ "/old": "/guide/install" });
		const index = nextra.read("content/index.mdx");
		expect(index).toContain(":::tab[npm]\nnpm i\n:::");
		expect(index).toContain(":::files\n- content/\n  - index.mdx\n- a.js\n:::");
		expect(nextra.read("content/secret.mdx")).toContain("sidebar: false");
		expect(nextra.read("content/guide/install.mdx")).toContain('```js title="a.js" {1}\n');

		const fumadocs = await moved({
			"source.config.ts": "export default {};",
			"content/docs/meta.json": '{ "pages": ["index", "---Learn---", "guide", "..."] }',
			"content/docs/index.mdx": '---\ntitle: Hello\nfull: true\n---\n\n<Callout type="warn" title="Hot">Lamp</Callout>\n\n<Widget />',
			"content/docs/guide/meta.json": '{ "title": "User guide", "pages": ["tune", "install"] }',
			"content/docs/guide/install.mdx": "---\ntitle: Install\n---\n\nx",
			"content/docs/guide/tune.mdx": "---\ntitle: Tune\n---\n\n[Install](/docs/guide/install)",
			"content/docs/zoo.mdx": "---\ntitle: Zoo\n---\n\nx",
		});
		expect(fumadocs.codes).toEqual(['component/unknown unknown component "Widget"']);
		expect(notesOf(fumadocs)).toContain("components/Widget.tsx");
		expect(fumadocs.read("content/docs/index.mdx")).toBe("---\ntitle: Hello\n---\n\n:::warning[Hot]\nLamp\n:::\n\n<Widget />\n");
		expect(JSON.parse(fumadocs.read("pancakemd.config.json")).nav.docs).toEqual(["index", { label: "Learn", items: [{ label: "User guide", items: ["guide/tune", "guide/install"] }, "zoo"] }]);
	});

	test("Mintlify: menus in tabs, global links, columns, tiles, colours and variables", async () => {
		const site = await moved({
			"docs.json": JSON.stringify({
				name: "Lantern",
				variables: { productName: "Acme" },
				navigation: {
					global: { anchors: [{ anchor: "Changes", href: "/changelog" }, { anchor: "Blog", href: "https://example.com/blog" }] },
					tabs: [
						{ tab: "Docs", anchors: [{ anchor: "Guides", pages: ["start"] }] },
						{ tab: "Tools", menu: [{ item: "API", groups: [{ group: "Core", openapi: "/openapi.json", pages: ["api/overview", "GET /lamps"] }] }, { item: "SDKs", pages: ["sdk/fetch"] }] },
					],
				},
			}),
			"openapi.json": JSON.stringify({ openapi: "3.0.0", info: { title: "API", version: "1" }, paths: { "/lamps": { get: { summary: "List lamps", responses: { 200: { description: "ok" } } } } } }),
			"a.svg": svg,
			...Object.fromEntries(["changelog", "api/overview", "sdk/fetch"].map((name) => [`${name}.mdx`, page(name)])),
			"snippets/hi.mdx": "Hi {name}.",
			"start.mdx": [
				'---\ntitle: Start\n---\nimport Hi from "/snippets/hi.mdx";',
				"{{productName}} and `{{productName}}`.",
				'<Hi name="you" />',
				"<Columns cols={2}>\n  <Column>\n  **One**\n  </Column>\n  <Column>\n  Two\n  </Column>\n</Columns>",
				'<Tile href="/changelog" title="News" description="What changed"><img src="/a.svg" alt="x" /></Tile>',
				'<Color variant="compact">\n  <Color.Item name="blue" value="#3B82F6" />\n</Color>',
				'<Prompt description="Write docs" actions={["copy"]}>\nYou write.\n</Prompt>',
			].join("\n\n"),
		});
		expect(site.codes).toEqual([]);
		const start = site.read("content/start.mdx");
		expect(start).toContain(":var[productName] and `Acme`.");
		expect(site.read("variables.yml")).toBe("productName: Acme\n");
		expect(start).toContain("::::columns\n:::column\n**One**\n:::\n\n:::column\nTwo\n:::\n::::");
		expect(start).toContain(':::card[News]{href="/changelog" image="/a.svg"}\nWhat changed\n:::');
		expect(start).toContain("- blue :color[#3B82F6]");
		expect(start).toContain('````text title="Write docs"\nYou write.\n````');
		expect(notesOf(site)).toContain("This text got {name}");
		expect(JSON.parse(site.read("pancakemd.config.json")).nav).toEqual([
			{ label: "Docs", items: [{ label: "Guides", items: ["start"] }] },
			{ label: "Tools", items: [{ label: "API", items: [{ label: "Core", items: ["api/overview"] }] }, { label: "SDKs", items: ["sdk/fetch"] }] },
			"changelog",
			{ label: "Blog", href: "https://example.com/blog" },
		]);
	});

	test("GitBook: a root folder, groups over folders, cards, columns, files and shared text", async () => {
		const site = await moved({
			".gitbook.yaml": "root: ./docs/\n",
			"docs/SUMMARY.md": '# Table of contents\n\n* [Welcome](README.md)\n\n## Use it <a href="#use" id="use"></a>\n\n* [First](one/README.md)\n  * [Child](one/child.md)\n* [Other](two/page.md "Short")\n',
			"docs/README.md": [
				"# Lamps",
				'{% tabs %}\n\n{% tab title="Windows" icon="windows" %} For Windows {% endtab %}\n\n{% tab title="macOS" %}\nFor macOS\n{% endtab %}\n\n{% endtabs %}',
				'<table data-view="cards"><thead><tr><th></th><th></th><th data-hidden data-card-cover data-type="files"></th><th data-hidden data-card-target data-type="content-ref"></th></tr></thead><tbody><tr><td><strong>One</strong></td><td>All of it</td><td><a href=".gitbook/assets/a.png">a.png</a></td><td><a href="one/">one</a></td></tr></tbody></table>',
				'{% columns %}\n{% column width="50%" %}\n<a href="https://acme.dev" class="button primary" data-icon="rocket">Go</a>\n{% endcolumn %}\n\n{% column %}\nB\n{% endcolumn %}\n{% endcolumns %}',
				'{% include ".gitbook/includes/part.md" %}',
				'{% file src=".gitbook/assets/manual.pdf" %}\nThe manual\n{% endfile %}',
				"{% if visitor.claims.beta %}\nBeta\n{% endif %}",
			].join("\n\n"),
			"docs/.gitbook/includes/part.md": "---\ntitle: Part\n---\n\nShared.\n",
			"docs/.gitbook/assets/a.png": "x",
			"docs/.gitbook/assets/manual.pdf": "x",
			"docs/one/README.md": "# One\n\nText\n",
			"docs/one/child.md": "# Child\n\nText\n",
			"docs/two/page.md": "# Two\n\nText\n",
		});
		expect(site.codes).toEqual([]);
		const home = site.read("content/README.md");
		expect(home).toContain(":::tab[Windows]\nFor Windows\n:::");
		expect(home).toContain(':::card[One]{href="one/" image="./assets/a.png"}\nAll of it\n:::');
		expect(home).toContain(':::column\n:button[Go]{href="https://acme.dev"}\n:::');
		expect(home).toContain('::include{file="/_includes/part.md"}');
		expect(home).toContain("[The manual](<./assets/manual.pdf>)");
		expect(notesOf(site)).toContain("{% if %}");
		const config = JSON.parse(site.read("pancakemd.config.json"));
		expect(config.title).toBe("Lamps");
		expect(config.nav).toEqual(["README", { label: "Use it", items: [{ label: "First", items: ["one/README", "one/child"] }, "two/page"] }]);
		await build(site.out, { quiet: true });
		expect(site.read("dist/two/page/index.html")).toContain("Use it");
	});

	test("Hugo: dates in TOML, parameters, aliases, options of code and its own shortcodes", async () => {
		const site = await moved({
			"hugo.toml": "title = 'Docs'\n[params]\nshop = 'Lampstore'\n",
			"content/_index.md": "+++\ntitle = 'Docs'\n+++\n\nHi.\n",
			"content/lamps/a.svg": svg,
			"content/lamps/one.md": [
				"+++\ntitle = 'One'\ndate = 2025-01-15T12:00:00Z\naliases = ['/old', 'older']\n[params]\ncolor = 'red'\n+++",
				'A {{% param "color" %}} one at {{< param shop >}}. {{/* hidden */}}',
				"```go {linenos=table,hl_lines=[2],title=\"main.go\"}\na()\nb()\n```",
				"![Lamp](a.svg)\n{width=300}",
				'{{< mine a="b" >}}',
			].join("\n\n"),
		});
		expect(site.codes).toEqual([]);
		const one = site.read("content/lamps/one.md");
		expect(one).toContain("date: 2025-01-15T12:00:00Z");
		expect(one).toContain('redirectFrom: ["/old","/lamps/older"]');
		expect(one).toContain("A red one at Lampstore. \n");
		expect(one).toContain('```go title="main.go" {2} showLineNumbers\n');
		expect(one).toContain("![Lamp](a.svg){width=300}\n");
		expect(notesOf(site)).toContain("{{< mine >}}");
	});

	test("Hugo, Jekyll, docsify, Quarto and DocFX", async () => {
		const hugo = await moved({
			"hugo.toml": 'baseURL = "https://acme.dev/"\ntitle = "Lantern"',
			"content/_index.md": '+++\ntitle = "Lantern"\n+++\n\nHi',
			"content/docs/_index.md": "---\ntitle: Docs\nweight: 1\n---\n\nx",
			"content/docs/install.md": '---\ntitle: Install\nlinkTitle: Inst\nweight: 20\naliases: [/old-install/]\n---\n\n{{% alert title="Hot" color="warning" %}}\nLamp\n{{% /alert %}}',
			"static/a.png": "x",
		});
		expect(hugo.codes).toEqual([]);
		expect(hugo.read("content/index.md")).toBe("---\ntitle: Lantern\n---\n\nHi\n");
		expect(hugo.read("content/docs/install.md")).toBe('---\ntitle: Install\nsidebarLabel: Inst\norder: 20\nredirectFrom: "/old-install/"\n---\n\n:::warning[Hot]\nLamp\n:::\n');
		expect(hugo.has("content/public/a.png")).toBe(true);

		const jekyll = await moved({
			"_config.yml": "title: Lantern\nurl: https://acme.dev\nbaseurl: /lantern",
			"index.md": "---\ntitle: Home\nlayout: home\nnav_order: 1\n---\n\n[i]({% link docs/install.md %})",
			"docs/guide.md": "---\ntitle: Guide\nhas_children: true\n---\n\nx",
			"docs/install.md": "---\ntitle: Install\nparent: Guide\nnav_order: 2\npermalink: /install-it/\n---\n\nx",
			"docs/tune.md": "---\ntitle: Tune\nparent: Guide\nnav_order: 1\n---\n\nx",
		});
		expect(jekyll.codes).toEqual([]);
		expect(jekyll.read("content/docs/install.md")).toContain('redirectFrom: "/install-it/"');
		const settings = JSON.parse(jekyll.read("pancakemd.config.json"));
		expect(settings).toMatchObject({ site: "https://acme.dev", base: "/lantern", redirectHtml: true });
		expect(settings.nav.docs).toEqual([{ label: "Guide", items: ["guide", "tune", "install"] }]);

		const docsify = await moved({
			"index.html": "<script>window.$docsify = { name: 'Lantern', repo: 'acme/lantern', loadSidebar: true }</script>",
			"_sidebar.md": "* [Home](/)\n* Guide\n  * [Install](install.md)\n",
			"README.md": "# Lantern\n\n!> Hot\n\n[i](install.md)",
			"install.md": "# Install\n\n## One :id=first\n\nx",
		});
		expect(docsify.codes).toEqual([]);
		expect(docsify.read("content/README.md")).toContain(":::warning\nHot\n:::");
		expect(docsify.read("content/install.md")).toContain("## One {#first}");

		const quarto = await moved({
			"_quarto.yml": "project:\n  type: book\nbook:\n  title: Lantern\n  chapters:\n    - index.qmd\n    - intro.qmd\n",
			"index.qmd": "---\ntitle: Hello\n---\n\n[intro](intro.qmd)",
			"intro.qmd": "# Intro\n\n::: {.callout-tip}\nTip\n:::",
		});
		expect(quarto.codes).toEqual([]);
		expect(quarto.read("content/index.md")).toContain("[intro](./intro.md)");

		const docfx = await moved({
			"docfx.json": '{ "build": { "globalMetadata": { "_appTitle": "Lantern" } } }',
			"index.md": "# Lantern\n\n[!INCLUDE [x](includes/x.md)]",
			"includes/x.md": "Shared",
		});
		expect(docfx.codes).toEqual([]);
		expect(docfx.read("content/index.md")).toContain('::include{file="/_includes/x.md"}');
		expect(JSON.parse(docfx.read("pancakemd.config.json")).title).toBe("Lantern");
	});
});
