---
title: Badges and icons
description: A small label such as New or Beta, and any Lucide icon, inside a line of text.
seoTitle: "Badges and icons in Markdown | PancakeMD"
seoDescription: "Put a label such as New or Beta, or any Lucide icon, inside a line of Markdown."
---

:::demo
Drafts :badge[New] are saved without a connection :icon[wifi-off].
:::

## Badges

A badge is grey, such as :badge[New] and :badge[Beta]. Words that ask for action have a colour: :badge[Deprecated] :badge[Security] :badge[Breaking] :badge[Removed]

For another colour, choose a `tone`: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special`. An `icon` goes in front of the text, and `plain` leaves out the background.

:::demo
:badge[Yearly plan]{tone=special icon=calendar}
:::

To put a badge next to a page in the sidebar, use [`badge` in its frontmatter](../reference/02-frontmatter.md).

## Icons

Use any name from the [Lucide set](https://lucide.dev/icons): :icon[printer] :icon[map] :icon[key-round] :icon[terminal]

A page contains only the icons it uses. A name that does not exist gives a warning with the closest match.

Screen readers skip an icon, because the words next to it already say what it means. When the icon stands alone, describe it with `alt`:

```md
| App | Works offline |
|---|---|
| Phone | :icon[circle-check]{alt="Yes"} |
```

## Your own icons

Put an SVG file in `components/icons`. The file `components/icons/logo.svg` is `:icon[logo]`, and works as the `icon` of a card, tab or aside too. It takes the colour of the text around it. A file with the name of an existing icon replaces that icon.
