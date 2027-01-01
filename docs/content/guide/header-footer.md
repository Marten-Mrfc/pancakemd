---
title: Header, footer and logo
sidebarLabel: Header and footer
description: Put your logo, links, a message and a footer on every page, and choose what stands below the text.
seoTitle: "Logo, header links and footer for docs | PancakeMD"
seoDescription: "Add a logo with a dark version, links in the header, an announcement bar, footer columns and an edit link to a documentation site, each with a few lines."
keywords: [logo, brand, announcement, banner, footer, edit this page, last updated, contributors, github link, topbar, remove footer]
searches: [logo, footer, remove footer, announcement]
---

Everything around your text comes from a few options. This is a config with all of them, to copy and cut down:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Lantern",
	logo: { light: "logo.svg", dark: "logo-dark.svg" },
	announcement: {
		text: "Lantern 3 is out. See what changed.",
		href: "/changelog/",
	},
	links: [
		{
			label: "GitHub",
			href: "https://github.com/acme/lantern",
			icon: "github",
		},
	],
	footer: {
		text: "© Acme. The text is under CC BY 4.0.",
		columns: [
			{
				title: "Docs",
				links: [{ label: "Install", href: "/guide/install/" }],
			},
			{
				title: "Company",
				links: [{ label: "About us", href: "https://acme.example" }],
			},
		],
	},
});
```

## Your logo

Put the file in `content/`, and its name in `logo`. It stands before the name of the site. An SVG stays sharp on every screen.

| Your logo | Write |
|---|---|
| Can be seen on light and on dark | `logo: "logo.svg"` |
| Needs another colour on dark | `logo: { light: "logo.svg", dark: "logo-dark.svg" }` |
| Has the name in it | `logo: { light: "logo.svg", dark: "logo-dark.svg", replacesTitle: true }` |

The icon in the tab of the browser is [another file](./being-found.md#the-icon-in-the-tab). Without one, your logo is used.

## Links in the header

The folders in `content/` are in the header by themselves, from the second one on. `links` adds your repository, a chat or a list of links at the right. [Links in the header](./navigation.md#links-in-the-header) shows each form.

## A message for everybody

`announcement` puts one line above the header. Use it for a new version, or for a fault that many readers run into now. Readers can close it, and see it again when you change the text. Take it away when it is old, because a line that is always there is not read.

For a message about one page, use an [aside](../components/asides.md) on that page.

## The footer

`text` is a line at the bottom of every page, and `columns` are lists of links above it. Without `footer` there is none, which is fine for a small site.

An address that starts with `/` is a page of your site, also when that [is in a folder](./publishing.md#set-the-address).

## Below the text

| On the page | When | Change it |
|---|---|---|
| **Edit this page** | Your repository is on GitHub, GitLab, Bitbucket or Codeberg | `editLink: false` hides it. For another place, give an address with `{path}` in it, such as `"https://git.acme.example/edit/main/content/{path}"`. That becomes the path of the page in `content/` |
| **Last updated** | The folder is in git | `lastUpdated: false` hides it |
| **The people who worked on it** | Only with `contributors: true`, because it publishes their names | The names come from git |
| **Was this page helpful?** | Only with [`feedback`](./feedback.md) | The answers go where you say |
| **Previous and next** | There is another page in the section | They follow the [order of the sidebar](./navigation.md#put-pages-in-order) |

:::tip[Hide Edit this page for a private repository]
Readers who have no access to it get an error page there.
:::

## More than this

Another line in the footer, a button in the header or a part in another place is a small file. [Change a component](./components.md#add-to-a-part-of-the-page) has an example of each.

Do all sites of your company need the same header and footer? [Share a theme](./sharing.md).
