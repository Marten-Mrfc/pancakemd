---
title: Tabs
description: Shows one variant of a text at a time, such as the install steps for each system.
seoTitle: "Tabs in Markdown | PancakeMD"
seoDescription: "How to put tabs in a Markdown page, such as install steps for each system. A reader's choice counts for every tab list with the same key."
---

:::demo
<Tabs syncKey="os">
<Tab label="macOS">Drag the app to Applications.</Tab>
<Tab label="Windows">Run the installer.</Tab>
<Tab label="Linux">Unpack the archive in `/opt`.</Tab>
</Tabs>
:::

The choice is remembered for the next page. Tabs named after an operating system start on the reader's own.

## Without tags

This form is the same, and also works in a list or another block:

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

## Options

| Option | On | What it does |
|---|---|---|
| `label` | `Tab` | Text on the tab |
| `icon` | `Tab` | An [icon](./badges-and-icons.md) before the text |
| `syncKey` | `Tabs` | Groups with the same key switch together, on every page. A link can pick the tab: `?os=linux` |

Leave empty lines around longer content, such as a list or a code block:

````md
<Tabs>
<Tab label="Docker">

```sh
docker run -p 8080:80 app
```

</Tab>
</Tabs>
````

## When to use them

Use tabs when a reader needs exactly one of the options. When someone may want to compare them, show them below each other. For one choice at the top of a page, see [text for some readers](./audience.md).
