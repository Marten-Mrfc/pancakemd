---
title: Landing page
description: Open your site with a title, buttons and a picture instead of a normal page.
seoTitle: "Landing page in Markdown | PancakeMD"
seoDescription: "Make the front page of a documentation site in Markdown, with a large title, buttons, a picture and sections."
---

Add `layout: home` to a page. It stays ordinary Markdown, so it also reads well on GitHub and in the Markdown copies.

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

- The title and description become the opening.
- A first paragraph with nothing but links becomes the buttons: the first one filled, the others as links.
- A `sh` block with one command, before or after those links, stands beside the buttons, ready to copy.
- A [search field](../components/quotes-and-buttons.md#search-field), before or after those, gets a row of its own. That suits a help center.
- A first image, video, code block, [terminal replay](../components/replay.md) or [comparison](../components/compare.md) goes beside the title.
- On a wide screen the heading of a section stands beside its text, and stays in view while the text scrolls. Cards, columns and a showcase take the whole width.
- The sidebar and the table of contents are left out.

## Showcase

Text on one side, and what it is about on the other. Each heading starts a new part, with its image, video or code block below it. The reader picks a part. On a phone all parts follow each other.

```md
:::showcase
### Start with the panel

It shows every lamp and its level.

![The panel](./panel.png)

### Write a schedule

A schedule is a short text file.

![A schedule](./schedule.png)
:::
```

Write `:::showcase{scroll}` to let the picture follow the text while the reader scrolls. That suits an explanation in steps.

## Call to action

A last line with the next step. A paragraph of links becomes buttons here too.

```md
:::cta[Ready to try it?]
It takes about five minutes.

[Read the guide](./guide/index.md)
:::
```

## Your own landing page

Your [own components](./06-components.md#a-new-component) work here as on any page. Give the outer element the class `pc-wide` when it needs the whole width instead of the column beside the heading:

```tsx title="components/Prices.tsx"
export default function Prices() {
	return <div class="prices pc-wide">…</div>;
}
```

The home page of this site is made that way. It replaces the whole layout with its own `Home.tsx`, and has small components for the parts that move.

`--pc-hero-size` sets the size of the title. In Chrome this makes it fill the line:

```css title="components/Home.css"
.pc-hero h1 {
	text-fit: grow per-line-all;
}
```

Put a `Home.tsx` in `components/` to replace the whole layout, as with [any other part](./06-components.md).
