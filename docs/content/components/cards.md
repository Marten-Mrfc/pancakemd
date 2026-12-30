---
title: Cards
description: A list of links with a line about each, for the first page of a section.
seoTitle: "Cards and link grids in Markdown | PancakeMD"
seoDescription: "Turn a Markdown list of links into cards with a line of text, an icon or a picture, for the first page of a section."
---

::::demo
:::cards
- [Get started](../guide/01-start.md) — Install PancakeMD and write a first page.
- [Styles](../guide/05-styles.md) — Change colours, fonts and spacing.
- [Components](../guide/06-components.md) — Replace a part of the page with your own.
:::
::::

Each list item is a card. The text after the dash is optional, and so is an [icon](./badges-and-icons.md) before the link. A bold title instead of a link makes a card that is not clickable.

On a page without side columns, such as a [landing page](../guide/10-landing-page.md), the cards stand next to each other.

## Cards with a picture

A picture before the link becomes the top of the card, and the cards stand next to each other. It can have a [dark version](../guide/04-images.md#caption-size-and-dark-theme):

::::demo
:::cards{cols=2}
- ![Four lamps with their level](../images/panel.png){dark=../images/panel-dark.png} [Images](../guide/04-images.md) — All lamps on one screen.
- ![Page of an endpoint](../images/example-api.png){dark=../images/example-api-dark.png} [REST API](../examples/api.md) — One of the example sites.
:::
::::

## Cards with more in them

Write a card out when it needs a colour or more than one line. The outer block has one colon more than the blocks inside it.

:::::demo
::::cards{cols=2}
:::card[The panel]{href=../guide/04-images.md image=../images/panel.png}
All lamps on one screen.
:::
:::card[Something is broken]{href=https://github.com icon=bug tone=danger}
An arrow shows that this link goes to another site.
:::
::::
:::::

| Option | What it does |
|---|---|
| `href` | Where the card goes |
| `icon` | An [icon](./badges-and-icons.md) at the top |
| `tone` | Colour of the icon: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special` |
| `image` | A picture at the top, and `alt` to describe it |
| `horizontal` | Icon or picture at the side instead of above |
| `cols` on `cards` | How many cards stand next to each other when there is room. Default: 1, or 3 with pictures |

## The card of a page

`::page` takes the title, description and icon from the page itself:

:::demo
::page{to=../guide/08-publishing.md}
:::

Between the brackets you can give it another title: `::page[Put it online]{to=../guide/08-publishing.md}`.

## The pages of a folder

`::pages` lists every page next to the one you write it on. A new page, title or description shows up by itself, which suits the `index.md` of a section:

:::demo
::pages{from=../reference/index.md}
:::

| Option | What it does |
|---|---|
| `from` | Folder with the pages. Without it, the folder of the page |
| `cols` | Cards next to each other when there is room. Default: 1 |

The pages stand in the order of the sidebar, also when [`nav`](../guide/03-navigation.md#changing-the-sidebar-in-the-config) changes it. A folder gets one line, for its own page. Pages with `sidebar: false` are left out.
