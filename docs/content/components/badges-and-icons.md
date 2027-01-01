---
title: Badges and icons
description: A small label such as New or Beta, and any Lucide icon, inside a line of text.
seoTitle: "Badges and icons in Markdown | PancakeMD"
seoDescription: "Put a label such as New or Beta, or any Lucide icon, inside a line of Markdown."
keywords: [badge, label, tag, pill, icon, svg, lucide, emoji]
---

:::demo
Drafts :badge[New] are saved without a connection :icon[wifi-off].
:::

## Badges

A badge says something about the word before it, in one or two words. It is grey, such as :badge[New] and :badge[Beta]. Words that ask for action have a colour by themselves: :badge[Deprecated] :badge[Security] :badge[Breaking] :badge[Removed]

:::demo
:badge[Yearly plan]{tone=special icon=calendar}
:::

| Option | What it does |
|---|---|
| `tone` | Another colour: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special` |
| `icon` | An icon in front of the text |
| `plain` | Leaves out the background |

For "since version 2.4", use [`:since[2.4]`](./changelog.md#mark-what-is-new-elsewhere). A badge beside a page in the sidebar is [`badge` in its frontmatter](../reference/02-frontmatter.md).

## Icons

Use any name from the [Lucide set](https://lucide.dev/icons): :icon[printer] :icon[map] :icon[key-round] :icon[terminal]. Lucide has no brands, so PancakeMD adds :icon[github] `github`, :icon[gitlab] `gitlab`, :icon[slack] `slack` and :icon[youtube] `youtube`.

A name that does not exist gives a warning with the closest match. A page contains only the icons that it uses.

Screen readers skip an icon, because the words beside it already say what it means. When an icon stands alone, describe it with `alt`:

```md
| App | Works offline |
|---|---|
| Phone | :icon[circle-check]{alt="Yes"} |
```

## Your own icons

Put an SVG file in `components/icons`. `components/icons/logo.svg` is then `:icon[logo]`, and also works as the `icon` of a card, tab or aside. It takes the colour of the text around it. A file with the name of an existing icon replaces that icon.

## Change their looks

The looks are in `Badge.css` and `Icon.css`. `npx pancakemd eject Badge` starts a stylesheet of your own.
