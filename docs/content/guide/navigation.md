---
title: Pages and navigation
description: How files and folders become addresses, a sidebar and an order, and how to change that.
seoTitle: "Sidebar and navigation from folders | PancakeMD"
seoDescription: "How a folder of Markdown files becomes the addresses, the sidebar and the order of a documentation site, and how to change it."
keywords: [sidebar, menu, order, hide a page, nav, sections, header links, 404, table of contents]
searches: [sidebar order, hide page, rename page]
---

Your folders are the structure of the site. Add a file and it is in the sidebar. There is no list to keep up to date.

:::files[What each file becomes]
- content/
  - index.md `/`
  - guide/ A section, with a name in the header
    - index.md `/guide/`
    - 01-install.md `/guide/install/`
    - 02-first-lamp.md `/guide/first-lamp/`
    - advanced/ A group in the sidebar
      - index.md `/guide/advanced/`
      - clusters.md `/guide/advanced/clusters/`
  - reference/ Another section
    - config.md `/reference/config/`
:::

## Put pages in order

Pages are sorted by file name, so a number in front sets the order. It does not appear in the address: you can change the order without breaking a link.

To keep numbers out of your file names, set `order` in the frontmatter. For a folder, that goes in its `index.md`:

```md title="content/guide/index.md"
---
title: Guide
order: 1
---
```

Folders without a number or `order` come in this way: the ones you wrote, then those made from an [API description](./api.md), then a [blog](./blog.md).

## Name a section or a group

The title of its `index.md` is the name, and a click on it opens that page. Without an `index.md`, the name of the folder is used.

## Change how one page appears

```md
---
title: Installing Lantern on a computer without internet
sidebarLabel: Offline install
badge: new
---
```

| Field | What it does |
|---|---|
| `sidebarLabel` | A shorter name |
| `badge` | A small label behind the name |
| `icon` | An [icon](../components/badges-and-icons.md#icons) before the name |
| `sidebar: false` | Leaves the page out. It can still be opened and found |
| `unlisted: true` | Leaves it out everywhere, also in the search. Only who has the address gets there |

## One sidebar for a small site

A small site does not need sections. Put pages directly in `content/`, next to `index.md`, and the whole site gets one sidebar: those pages first, then a group for each folder.

```text
content/
  index.md                 /
  install.md               /install/
  usage.md                 /usage/
  recipes/                 a group
    night-light.md         /recipes/night-light/
```

A single page such as `content/privacy.md` has that effect too. Put `sidebar: false` in it to keep a sidebar for each folder. To have one sidebar with folders only, [write `nav` as one list](#another-order-than-your-folders).

## Another order than your folders

`nav` in the config changes the sidebar of a section without moving a file. Name only what you want to change:

```ts title="pancakemd.config.ts"
export default defineConfig({
	nav: {
		guide: [
			"install",
			{
				label: "When it stays dark",
				icon: "wrench",
				items: ["faq", "advanced/clusters", { label: "Ask in chat", href: "https://chat.lantern.dev" }],
			},
			"...",
			"/reference/config",
		],
	},
});
```

| You write | You get |
|---|---|
| `"install"` | A page or folder in the section |
| `"/reference/config"` | A page of another section, which can then be in two places |
| `{ label, items }` | A group. It can have an `icon`, a `badge` and `collapsed: true` |
| `{ label, href }` | A link with its own name, to a page or another website |
| `"..."` | Every page you did not name. Without it, those come at the end |

So a new page always shows up, also when you forget to add it. Addresses stay the same, because those come from the folders. PancakeMD warns about a page that does not exist or is named twice.

Is `nav` one list, without the names of sections? Then the whole site gets one sidebar: `nav: ["start", "guide/install", "..."]`. In several [languages](./languages.md), write a label as `{ en: "Help", nl: "Hulp" }`.

The [sidebar of this guide](https://github.com/Marten-Mrfc/pancakemd/blob/main/docs/pancakemd.config.ts) is made with `nav`.

## Links in the header

The sections are there already. [`links`](../reference/01-config.md#look) adds others at the right, and one with `items` opens a list:

```ts title="pancakemd.config.ts"
export default defineConfig({
	links: [
		{ label: "GitHub", href: "https://github.com/acme/lantern", icon: "github" },
		{
			label: "Community",
			items: [
				{ label: "Chat", href: "https://chat.lantern.dev", icon: "message-circle" },
				{ label: "Forum", href: "https://forum.lantern.dev" },
			],
		},
	],
});
```

When the sections do not fit, a button at the end of the row shows the rest.

## Move or rename a page

Renaming a file by hand breaks every link to it. Let PancakeMD do it:

```sh
npx pancakemd move guide/setup.md guide/install.md
npx pancakemd move guide/faq.md help/
npx pancakemd move guide handbook
```

The links to the page and the links inside it still work, translations come along, and the old address leads readers to the new one. For a page that nobody has seen yet, add `--no-redirect`.

Did you already move the file? [`check --fix`](./checking.md#let-it-repair) repairs the links to it.

## What readers can change

- **Width of the sidebar.** They drag its edge, click it for the next width, or use the arrow keys. A double click brings back the normal width.
- **No sidebar at all.** The button at its top hides it together with the table of contents, and so does :kbd[Mod+\\].

On a phone, the sections and the sidebar are in a menu. The header slides away while someone scrolls down. The bar with the current heading stays, and opens the table of contents.

:::details[Leave these buttons out]
Add a component that shows nothing:

```tsx title="components/SidebarEdge.tsx"
export default function SidebarEdge() {
	return null;
}
```
:::

## Readers who come back

Somebody read your page last month, and you changed two paragraphs. They get a small message with the number of parts that changed since their visit, and a button that leads from one to the next. The parts have a mark beside them.

This needs the "last updated" date, which comes from git. Their own browser remembers what they read, for the last 100 pages, and nothing is sent. To leave it out:

```ts title="components/PageMeta.client.ts"
export default null;
```

## The page for a wrong address

It is there already, with a search field and the pages whose address is closest. To write your own, add `content/404.md`.

:::details[Sections with thousands of pages]
From about 600 links on, a page has only the part of the sidebar around its own link. The browser gets the rest when a reader opens a group or scrolls to the end. That keeps 20,000 pages in one folder at 23 kB each, instead of more than 1 MB. The link "More pages" at the end is `components/SidebarMore.tsx`.
:::
