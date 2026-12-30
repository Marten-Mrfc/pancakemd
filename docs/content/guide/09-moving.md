---
title: Moving from another tool
description: Convert a Docusaurus, VitePress, Starlight or MkDocs site.
seoTitle: "Migrate from Docusaurus or MkDocs | PancakeMD"
seoDescription: "Convert a Docusaurus, VitePress, Starlight or MkDocs site with one command. Your pages, sidebar and addresses come along."
---

PancakeMD converts sites of Docusaurus, VitePress, Starlight and MkDocs (with Material):

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

The old folder is only read, and it does not need its dependencies installed. The new one gets:

- your pages, with asides, tabs, code options, buttons and the other syntax rewritten
- images and other files
- the order, groups and names of the old sidebar
- title, address, logo, header links and redirects in `pancakemd.config.json`
- the same page addresses, and redirects from the old ones where that is not possible
- the ids of headings, written as `{#old-id}` where PancakeMD would make another one
- the posts, dates, authors and tags of a Docusaurus or Material blog, as a [blog](./15-blog.md)
- translations, with [`languages`](./13-languages.md) set, when the main language is not in a folder of its own

These stay for you to do:

- React and Vue components of your own site
- pages written in React instead of Markdown, such as `src/pages/index.js` of Docusaurus
- older versions of Docusaurus docs, in `versioned_docs`. Only the newest docs are moved

The command ends with a list of what it found, and runs [`pancakemd check`](../reference/03-commands.md#check) on the result. The command runs the old config file to read it, so use it on your own sites.

Not sure yet? See how PancakeMD [compares with other tools](./21-comparison.md).

## What changes

This is what `migrate` rewrites, and what to change in a site that you move by hand.

### From Docusaurus

| Docusaurus | PancakeMD |
|---|---|
| `docs/` | `content/` |
| `:::note Title` | `:::note[Title]` |
| `:::info`, `:::tip`, `:::warning`, `:::danger` | the same |
| `<TabItem value="a" label="A">` | `<Tab label="A">` |
| `sidebar_label`, `sidebar_position` | `sidebarLabel`, a number in the file name |
| `_category_.json` | `index.md` in the folder |
| Swizzling | a file with the same name in `components/` |

HTML with `className` and `style={{ color: "red" }}` works as it is. React components do not run in PancakeMD. A component without state usually works after you take out its hooks; one with state needs a [browser script](./07-scripts.md).

### From VitePress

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

### From Starlight

| Starlight | PancakeMD |
|---|---|
| `src/content/docs/` | `content/` |
| `:::note[Title]` | the same |
| `import { Tabs, TabItem } from …` | no import, `<Tabs>` and `<Tab>` |
| `sidebar` in the config | folders and file names |
| `sidebar.label` in frontmatter | `sidebarLabel` |

### From MkDocs

| MkDocs | PancakeMD |
|---|---|
| `docs/` | `content/` |
| `!!! note "Title"` and indented text | `:::note[Title]`, text, `:::` |
| `??? note "Title"` | `:::details[Title]` |
| `=== "Tab"` | `<Tabs>` and `<Tab label="Tab">` |
| `nav` in `mkdocs.yml` | folders and file names |

### From plain Markdown

Copy it to `content/` and run `npx pancakemd dev`. Frontmatter with `title` and `description` works as it is. Warnings in the terminal tell you what is left.

Unlike on GitHub, Markdown inside an HTML element such as `<div>` or `<details>` is Markdown, also without an empty line after the tag.

## Keep old addresses working

Addresses follow the files. When a page gets a new address, name the old one in its frontmatter:

```md
---
title: Install
redirectFrom: /docs/setup/
---
```

For addresses without a page of their own, use `redirects` in the [config](../reference/01-config.md).
