---
title: Tabs
description: One variant of a text at a time, such as the install steps for each system.
seoTitle: "Tabs in Markdown | PancakeMD"
seoDescription: "How to put tabs in a Markdown page, such as install steps for each system. A reader's choice counts for every tab list with the same key."
keywords: [tabs, tabbed, os, operating system, sync, switch]
---

:::demo
<Tabs syncKey="os">
<Tab label="macOS">Drag the app to Applications.</Tab>
<Tab label="Windows">Run the installer.</Tab>
<Tab label="Linux">Unpack the archive in `/opt`.</Tab>
</Tabs>
:::

Readers choose once: every group with the same `syncKey` follows, also on the next page. Tabs named after an operating system start on the reader's own.

## When to use them

Use tabs when each reader needs exactly one of them.

| Your case | Use |
|---|---|
| Readers want to compare the options | Put them below each other, or in a [table](./tables.md) |
| Only code differs | [Code groups](./code-groups.md) |
| One choice decides many parts of the page | [Text for some readers](./audience.md) |
| Everybody has to read all of it | Headings. What is behind a tab gets read less |

## Two ways to write them

Tags suit short texts. With colons, they also work in a list or inside another block:

:::::demo
::::tabs{syncKey=place}
:::tab[Cloud]{icon=cloud}
Nothing to install.
:::
:::tab[Own server]{icon=server}
Needs 200 MB of memory.
:::
::::
:::::

With tags, leave empty lines around longer content, such as a list or a code block:

````md
<Tabs>
<Tab label="Docker">

```sh
docker run -p 8080:80 app
```

</Tab>
</Tabs>
````

## Options

| Option | On | What it does |
|---|---|---|
| `label` | `Tab` | Text on the tab |
| `icon` | `Tab` | An [icon](./badges-and-icons.md#icons) before the text |
| `syncKey` | `Tabs` | Groups with the same key switch together, on every page |

A link can choose the tab: [this page with Linux](./tabs.md?os=linux) has `?os=linux` behind its address.

## Change its looks

The files are `Tabs.css` for the looks and `Tabs.client.ts` for what happens in the browser. `npx pancakemd eject Tabs` starts a stylesheet of your own.
