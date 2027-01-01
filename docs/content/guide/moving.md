---
title: Moving from another tool
description: Convert a site of Docusaurus, MkDocs, Mintlify, GitBook or another tool with one command, and keep its addresses.
seoTitle: "Migrate from Docusaurus, MkDocs or Mintlify | PancakeMD"
seoDescription: "Convert a Docusaurus, VitePress, Starlight, MkDocs, Mintlify or GitBook site with one command. Pages, sidebar and addresses come along."
keywords: [migrate, migration, convert, docusaurus, vitepress, starlight, mkdocs, material, mintlify, gitbook, nextra, fumadocs, mdbook, docsify, hugo, jekyll, quarto, sphinx, docfx, switch, import]
searches: [migrate, docusaurus]
---

One command makes a new site from your old one. Your old folder is only read, so you can try it and decide later:

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

It knows 17 tools:

| Your pages are in | Tools |
|---|---|
| Markdown with blocks or components | [Docusaurus](#from-docusaurus), [VitePress](#from-vitepress), [Starlight](#from-starlight), [MkDocs](#from-mkdocs) with Material, [Mintlify, Nextra and Fumadocs](#from-mintlify-nextra-or-fumadocs) |
| Mostly plain Markdown | GitBook, mdBook, docsify, Hugo, Jekyll, DocFX |
| Markdown for science | Quarto, MyST, Jupyter Book, Sphinx |

The old site does not need its dependencies installed. For some tools the command runs the config file to read it, so use it on sites that you trust.

## Step by step

<Steps checkable>

1. Run `migrate`. It ends with a list of what it could not convert, and checks the result.
2. Look at the new site: `cd new-docs`, `npm install` and `npx pancakemd dev`. Keep the old one open beside it.
3. Go through the list. Most of it is components of your own. [Write them again](./components.md), or leave them out.
4. Run `npx pancakemd check`, and repair what it finds. `check --fix` does the clear ones.
5. [Compare the addresses](#find-addresses-that-would-break) with those of the old site, while that is still online.
6. [Publish](./publishing.md) on the address of the old site. Then links from other sites keep working.

</Steps>

## Find addresses that would break

Search engines, bookmarks and other sites link to the pages of your old site. This reads its sitemap, and finds each address that would lead nowhere on the new one:

```sh
npx pancakemd check --old-site https://docs.example.com
```

```text wrap
▲ /start/words/ was on the old site, and leads nowhere now  route/lost
  in guide/words.md: If this page took its place, add redirectFrom: /start/words/
```

Add [`redirectFrom`](./being-found.md#when-a-page-moves) where it says so, and run it again until it finds nothing. Does the old site have no sitemap? Put its addresses in a file, one on each line, and give the name of that file.

This works for any old site, also one that you did not convert.

:::details[Addresses that end in .html]
Sites of Sphinx, mdBook, Jekyll, Quarto and DocFX often have addresses such as `/guide/install.html`. With this, each of them leads to the page without `.html`:

```ts title="pancakemd.config.ts"
export default defineConfig({
	redirectHtml: true,
});
```

`migrate` sets it for the tools that need it.
:::

## What comes along

<Columns>
<Column>

**Converted for you**

- pages, with asides, tabs, code options and buttons
- images and other files
- order, groups and names of the sidebar
- title, address, logo, header links and redirects
- shared pieces of text, and the variables and accent colour of Mintlify
- the address of every page, or a redirect from it
- the ids of headings, as `{#old-id}` where they would change
- posts, dates, authors and tags of a [blog](./blog.md)
- translations, as [`languages`](./languages.md)

</Column>
<Column>

**Stays for you to do**

- React and Vue components of your own. The list names them
- pages written in React, such as `src/pages/index.js` of Docusaurus
- older versions in `versioned_docs`. Only the newest docs are moved. From now on, [versions](./versions.md) come from Git tags
- translations whose main language is in a folder of its own
- redirects with a pattern, such as `/old/*`
- words that a Mintlify page passes to a snippet, `{% if %}` of GitBook, and shortcodes that a Hugo site made itself
- pages in reStructuredText, and notebooks
- what plugins added

</Column>
</Columns>

The next parts show what `migrate` rewrites. You need them to move a page by hand, or to get used to the new way of writing.

## From Docusaurus

| Docusaurus | PancakeMD |
|---|---|
| `docs/` | `content/` |
| `:::note Title` | `:::note[Title]` |
| `:::info`, `:::tip`, `:::warning`, `:::danger` | the same |
| `<TabItem value="a" label="A">` | `<Tab label="A">` |
| `sidebar_label`, `sidebar_position` | `sidebarLabel`, a number in the file name |
| `_category_.json` | `index.md` in the folder |
| Swizzling | a file with the same name in `components/` |

HTML with `className` and `style={{ color: "red" }}` works as it is. React components do not run in PancakeMD. A component without state usually works after you take out its hooks; one with state needs a [browser script](./scripts.md).

## From VitePress

| VitePress | PancakeMD |
|---|---|
| The folder with `.vitepress/` | `content/` |
| `::: tip Title` | `:::tip[Title]` |
| `::: code-group` | `:::code-group`, with `title="a.js"` instead of `[a.js]` |
| `// [!code ++]`, `// [!code focus]` | `ins={2}`, `focus={2}` after the language |
| `<<< ../src/file.js#part` | <code>```js file="../src/file.js#part"</code> |
| `<Badge type="tip" text="new" />` | `:badge[new]{tone=tip}` |
| `sidebar` in the config | folders and file names, or `nav` |
| `hero` and `features` on the home page | `layout: home`, buttons and cards |

Vue does not run in PancakeMD, so `<script setup>` is taken out and text between `{{` and `}}` is shown as written.

## From Starlight

| Starlight | PancakeMD |
|---|---|
| `src/content/docs/` | `content/` |
| `:::note[Title]` | the same |
| `import { Tabs, TabItem } from …` | no import, `<Tabs>` and `<Tab>` |
| `sidebar` in the config | folders and file names |
| `sidebar.label` in frontmatter | `sidebarLabel` |

## From MkDocs

| MkDocs | PancakeMD |
|---|---|
| `docs/` | `content/` |
| `!!! note "Title"` and indented text | `:::note[Title]`, text, `:::` |
| `??? note "Title"` | `:::details[Title]` |
| `=== "Tab"` | `<Tabs>` and `<Tab label="Tab">` |
| `nav` in `mkdocs.yml` | folders and file names |

## From Mintlify, Nextra or Fumadocs

| There | PancakeMD |
|---|---|
| `<Note>`, `<Tip>`, `<Warning>`, `<Callout type="warn">` | `:::note`, `:::tip`, `:::warning` |
| `<Check>` | `:::success` |
| `<Accordion title="More">` | `:::details[More]` |
| `<Card title="Start" href="/start">` | `:::card[Start]{href=/start}` |
| `navigation` in `docs.json`, `_meta` files, `meta.json` | file names, or `nav` in the config |

Other components of your own stay behind, and the list at the end names them.

## From plain Markdown

Nothing has to change. [Run PancakeMD in the folder](./any-folder.md), or copy the files to `content/`. Warnings in the terminal tell you what is left.

Unlike on GitHub, Markdown inside an HTML element such as `<div>` or `<details>` is Markdown, also without an empty line after the tag.

## Not sure yet?

[Compared with other tools](./comparison.md) says where another one suits you better. You can also run PancakeMD on the old folder first, without converting: [most of it works](./any-folder.md#folders-of-other-tools).
