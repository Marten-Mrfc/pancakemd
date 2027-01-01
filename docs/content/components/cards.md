---
title: Cards
description: A list of links with a line about each, for the first page of a section.
seoTitle: "Cards and link grids in Markdown | PancakeMD"
seoDescription: "Turn a Markdown list of links into cards with a line of text, an icon or a picture, for the first page of a section."
keywords: [card, grid, link card, overview, index page, subpages]
---

::::demo
:::cards
- [Get started](../guide/start.md) — Install PancakeMD and write a first page.
- [Styles](../guide/styles.md) — Change colours, fonts and spacing.
- [Components](../guide/components.md) — Replace a part of the page with your own.
:::
::::

Each list item is a card. The text after the dash is optional. A bold title instead of a link makes a card that is not clickable.

## When to use them

Cards help on a page where people choose where to go. In the middle of a text, a normal link is faster to read.

| Your case | Use |
|---|---|
| All pages of a folder | [`::pages`](#the-pages-of-a-folder), which keeps itself up to date |
| One page that matters here | [`::page`](#the-card-of-a-page) |
| A few links in a sentence | Links |
| Short texts side by side, without links | [Columns](./columns.md) |

## With an icon or a picture

An [icon](./badges-and-icons.md#icons) goes before the link. A picture there becomes the top of the card, and the cards stand next to each other. It can have a [dark version](../guide/images.md#caption-size-and-dark-theme):

::::demo
:::cards{cols=2}
- ![Four lamps with their level](../images/panel.png){dark=../images/panel-dark.png} [Images](../guide/images.md) — All lamps on one screen.
- ![Page of an endpoint](../images/example-api.png){dark=../images/example-api-dark.png} [REST API](../examples/api.md) — One of the example sites.
:::
::::

On a page without side columns, such as a [landing page](../guide/landing-page.md), cards stand next to each other by themselves.

## Cards with more in them

Write a card out when it needs a colour or more than one line:

:::::demo
::::cards{cols=2}
:::card[The panel]{href=../guide/images.md image=../images/panel.png}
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
| `icon` | An icon at the top |
| `tone` | Colour of the icon: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special` |
| `image` | A picture at the top, and `alt` to describe it |
| `horizontal` | Icon or picture at the side instead of above |
| `cols` on `cards` | How many cards stand next to each other when there is room. Default: 1, or 3 with pictures |

## The pages of a folder

`::pages` lists every page beside the one you write it on. A new page, title or description shows up by itself, so this suits the `index.md` of a section:

:::demo
::pages{from=../examples/index.md}
:::

| Option | What it does |
|---|---|
| `from` | Folder with the pages. Without it, the folder of the page |
| `cols` | Cards next to each other when there is room. Default: 1 |

The pages stand in the order of the sidebar, also when [`nav`](../guide/navigation.md#another-order-than-your-folders) changes it. A folder gets one card, for its own page. Pages with `sidebar: false` are left out.

## The card of a page

`::page` takes the title, description and icon from the page itself:

:::demo
::page{to=../guide/publishing.md}
:::

Between brackets you give it another title: `::page[Put it online]{to=../guide/publishing.md}`.

## Change its looks

`Card.css` has the looks of one card and `Cards.css` the grid. `npx pancakemd eject Card` starts a stylesheet of your own.
