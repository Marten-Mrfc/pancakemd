---
title: Landing page
description: Open your site with a title, buttons and a picture instead of a normal page.
seoTitle: "Landing page in Markdown | PancakeMD"
seoDescription: "Make the front page of a documentation site in Markdown, with a large title, buttons, a picture and sections."
keywords: [home page, hero, front page, showcase, call to action, cta]
searches: [home page, hero]
---

Add `layout: home` to a page:

```md title="content/index.md"
---
title: Light that follows your day
description: Lantern switches your lamps on and off for you.
layout: home
---

[Get started](./guide/index.md) [Source](https://github.com/acme/lantern)

![The Lantern panel](./panel.png)

## Every lamp in one place

The rest of the page.
```

[![A front page with a title, an install command and a block of code](../images/example-library.png){frame dark=../images/example-library-dark.png}](https://pancakemd.com/demo/library/)

It stays ordinary Markdown, so it also reads well on GitHub and for AI assistants. What stands where decides what it becomes:

| In the file | On the page |
|---|---|
| `title` and `description` | The large opening |
| A first paragraph with only links | Buttons, the first one filled |
| A `sh` block with one command | A command to copy, beside the buttons |
| A [search field](../components/quotes-and-buttons.md#search-field) | A row of its own, for a help center |
| A first image, video, code block, [replay](../components/replay.md) or [comparison](../components/compare.md) | Beside the title |
| A `##` heading | On a wide screen beside its text, and in view while the text scrolls |
| [Cards](../components/cards.md), columns and a showcase | The whole width |

A landing page has no sidebar and no table of contents.

## Showcase

Text on one side, and what it is about on the other. Each heading starts a new part, with its image, video or code block below it:

::::demo
:::showcase
### Start with the panel

It shows every lamp and its level.

![Four lamps with their level](../images/panel.png){dark=../images/panel-dark.png}

### Write a schedule

A schedule is a short text file.

```yaml
porch:
  on: sunset
  off: "23:00"
```
:::
::::

Where there is little room, as in this column or on a phone, the parts follow each other. On a wide page the reader picks one. Write `:::showcase{scroll}` to let the picture follow the text while the reader scrolls, which suits an explanation in steps.

## Call to action

End with the next step. A paragraph of links becomes buttons here too:

::::demo
:::cta[Ready to try it?]
It takes about two minutes.

[Get started](./start.md)
:::
::::

## Your own landing page

- **Another size for the title:** set `--pc-hero-size` in your [styles](./styles.md).
- **A block of your own:** write [a component](./components.md#write-a-new-component). Give its outer element the class `pc-wide` when it needs the whole width.
- **Another layout:** put a `Home.tsx` in `components/`, as with [any other part](./components.md). The home page of this site is made that way.

:::details[Let the title fill the line]
In Chrome, this makes it as large as fits:

```css title="components/Home.css"
.pc-hero h1 {
	text-fit: grow per-line-all;
}
```
:::
