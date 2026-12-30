---
title: Pages and navigation
description: How files and folders become addresses, a sidebar and an order.
seoTitle: "Sidebar and navigation from folders | PancakeMD"
seoDescription: "How a folder of Markdown files becomes the addresses, the sidebar and the order of a documentation site, and how to change it."
keywords: [sidebar, menu, order, hide a page]
---

The folders in `content` are the structure of the site. There is no separate list to keep up to date. Where folders are not enough, [change the sidebar in the config](#changing-the-sidebar-in-the-config).

```text
content/
  index.md                 /
  guide/
    index.md               /guide/
    01-install.md          /guide/install/
    02-first-lamp.md       /guide/first-lamp/
    advanced/
      index.md             /guide/advanced/
      clusters.md          /guide/advanced/clusters/
  reference/
    config.md              /reference/config/
```

## Sections

Each folder directly in `content` is a section with its own sidebar. Folders inside it become groups.

A small site does not need sections. With pages directly in `content`, next to `index.md`, the whole site gets one sidebar: first those pages, then a group for each folder.

```text
content/
  index.md                 /
  install.md               /install/
  usage.md                 /usage/
  recipes/                 a group
    night-light.md         /recipes/night-light/
```

To keep a section for each folder on a site with such a page, for example `content/privacy.md`, put `sidebar: false` in the frontmatter of that page.

A group takes its name from the title of its `index.md`. Clicking that name opens the page. Without an `index.md`, the name of the folder is used.

## Order

Pages are sorted by file name. Put a number in front to choose the order: `01-install.md`, `02-first-lamp.md`. The number does not appear in the address, so you can reorder pages without breaking links from outside.

Folders can have a number too. To keep it out of the name of a folder or file, set `order` in the frontmatter instead. For a folder, that is the `index.md` inside it:

```md title="content/guide/index.md"
---
title: Guide
order: 1
---
```

Sections without a number or `order` stand in this order: the ones you wrote, then those made from an [API description](12-api.md), then a [blog](15-blog.md). The links to the next and previous page skip the blog.

## Changing the sidebar for one page

```md
---
title: Installing Lantern on a computer without internet
sidebarLabel: Offline install
badge: new
---
```

- `sidebarLabel` is a shorter name.
- `badge` shows a small label next to it.
- `sidebar: false` leaves the page out. It can still be opened and found.

## Changing the sidebar in the config

`nav` changes the sidebar of a section without moving files. Name only what you want to change:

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

- A text is the path of a page or folder in the section. Start it with `/` for a page in another section, which can then be in two places.
- `{ label, items }` is a group. It can have an `icon`, a `badge` and `collapsed: true`.
- `{ label, href }` is a link with its own name, to a page or another website.
- `"..."` is the place of every page you did not name. Without it, those pages come at the end, so a new page always shows up.

On a site with [one sidebar](#sections), `nav` can be a list by itself: `nav: ["install", "usage", "..."]`.

`::pages`, the page to print and `llms.txt` use the same order. Addresses stay the same, because they come from the folders. PancakeMD warns about a page that does not exist or is in a section twice. With several [languages](13-languages.md), write a label as `{ en: "Help", nl: "Hulp" }`.

## Sections with thousands of pages

From about 600 links on, a page contains only the part of the sidebar around its own link. The browser gets the rest when a reader opens a group or scrolls to the end of the list. That keeps 20,000 pages in one folder at 23 kB each, instead of more than 1 MB.

The link at the end of such a list, "More pages", is `components/SidebarMore.tsx`.

## What readers can change

On a wide screen, readers can drag the edge of the sidebar to make it wider, which helps with long names. A click on the edge takes the next width, and the arrow keys work too. A double click brings back the normal width.

The button at the top of the sidebar hides the sidebar and the table of contents. :kbd[Mod+\\] does the same, and it is one of the actions in the search box. To leave both out of your site, add a `components/SidebarEdge.tsx` that returns nothing:

```tsx title="components/SidebarEdge.tsx"
export default function SidebarEdge() {
	return null;
}
```

## On a phone

Below 56rem the sections and the sidebar are in a menu, which opens with the button in the header and closes with a swipe. The header slides away while a reader scrolls down and comes back when they scroll up. The bar with the current heading stays, and opens the table of contents.

## Links in the header

[`links`](../reference/01-config.md#look) adds links to the right of the header. One with `items` opens a list:

```ts title="pancakemd.config.ts"
export default defineConfig({
	links: [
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

The sections come from your folders. When they do not fit in the header, a button at the end of the row shows the rest.

## The page that is shown for a wrong address

PancakeMD makes one, with search and the pages that are closest to the address. To write your own, add `content/404.md`.
