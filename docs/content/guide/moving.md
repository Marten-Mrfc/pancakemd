---
title: Moving from another tool
description: Convert a Docusaurus, VitePress, Starlight or MkDocs site with one command, and keep its addresses.
seoTitle: "Migrate from Docusaurus or MkDocs | PancakeMD"
seoDescription: "Convert a Docusaurus, VitePress, Starlight or MkDocs site with one command. Your pages, sidebar and addresses come along."
keywords: [migrate, migration, convert, docusaurus, vitepress, starlight, mkdocs, material, switch, import]
---

One command converts a site of Docusaurus, VitePress, Starlight or MkDocs (with Material). Your old folder is only read, so you can try it and decide later:

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

The old site does not need its dependencies installed. The command does run its config file to read it, so use it on sites that you trust.

## Step by step

<Steps checkable>

1. Run `migrate`. It ends with a list of what it could not convert, and checks the result.
2. Look at the new site: `cd new-docs`, `npm install` and `npx pancakemd dev`. Keep the old one open beside it.
3. Go through the list. Most of it is components of your own. [Write them again](./components.md), or leave them out.
4. Run `npx pancakemd check`, and repair what it finds. `check --fix` does the clear ones.
5. [Publish](./publishing.md) on the address of the old site. Then links from other sites keep working.
6. Open a few old addresses from your bookmarks or from a search engine.

</Steps>

## What comes along

<Columns>
<Column>

**Converted for you**

- pages, with asides, tabs, code options and buttons
- images and other files
- order, groups and names of the sidebar
- title, address, logo and header links
- the address of every page, or a redirect from it
- the ids of headings, as `{#old-id}` where they would change
- posts, dates, authors and tags of a [blog](./blog.md)
- translations, as [`languages`](./languages.md)

</Column>
<Column>

**Stays for you to do**

- React and Vue components of your own
- pages written in React, such as `src/pages/index.js` of Docusaurus
- older versions in `versioned_docs`. Only the newest docs are moved. From now on, [versions](./versions.md) come from Git tags
- translations whose main language is in a folder of its own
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

## From plain Markdown

Nothing has to change. [Run PancakeMD in the folder](./any-folder.md), or copy the files to `content/`. Warnings in the terminal tell you what is left.

Unlike on GitHub, Markdown inside an HTML element such as `<div>` or `<details>` is Markdown, also without an empty line after the tag.

## Not sure yet?

[Compared with other tools](./comparison.md) says where another one suits you better. You can also run PancakeMD on the old folder first, without converting: [most of it works](./any-folder.md#folders-of-other-tools).
