---
title: Asides
description: Tips, warnings and other remarks that stand apart from the text.
seoTitle: "Markdown callouts and admonitions | PancakeMD"
seoDescription: "How to write callouts in Markdown: note, tip, warning, danger and more, with a title of your own. GitHub alerts such as [!NOTE] work too."
keywords: [admonition, callout, alert, note, warning]
---

::::demo
:::tip[No restart needed]
The server reads its config again when the file changes.
:::
::::

Without a title, an aside gets the name of its variant.

## Variants

Each variant has its own icon, and one colour for its frame, tint and text.

:::note
The old address keeps working until March.
:::

:::info
Uploads are limited to 20 MB.
:::

:::tip
Press the up arrow to run the last command again.
:::

:::success
The page now shows your own logo.
:::

:::warning
Other users are signed out when you change this key.
:::

:::danger
This deletes every backup, and cannot be undone.
:::

These exist too: `important`, `caution`, `example`, `experimental`, `deprecated`, `bug` and `performance`.

The alerts of GitHub work as well: `> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]` and `> [!CAUTION]`.

## Options

| Option | What it does |
|---|---|
| `icon` | Another [icon](./badges-and-icons.md), or `icon=false` for none |
| `tone` | Another colour: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special` |
| `collapsible` | Closed until the reader opens it. Add `open` to start open |
| `id=name` | Lets you link to it with `#name` |

::::demo
:::note[Why midnight in UTC?]{icon=moon tone=special collapsible}
Servers in different countries then start a report at the same moment.
:::
::::

## Colours

Set `--pc-aside-info`, `--pc-aside-warning`, `--pc-aside-danger`, `--pc-aside-success`, `--pc-aside-tip`, `--pc-aside-note`, `--pc-aside-example` or `--pc-aside-experimental` in your [styles](../guide/05-styles.md). The default colours keep a contrast of 4.5:1 in light and dark, so check yours too.

```css
:root {
	--pc-aside-info: light-dark(#4338ca, #a5b4fc);
}
```

Two or three on a page is enough: use one for what a reader may skip, or must not miss. The rest is normal text.
