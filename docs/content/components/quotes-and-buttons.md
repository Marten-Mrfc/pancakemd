---
title: Quotes, colours and buttons
description: Small blocks for special moments, such as a quote with a name, a colour sample, a button, a search field and requirements.
seoTitle: "Buttons, download links and quotes in Markdown | PancakeMD"
seoDescription: "Small Markdown blocks: a button, a link to the newest GitHub release, a quote with a name, a colour sample to copy and a search field."
keywords: [quote, testimonial, button, cta, download, release, color, swatch, search field, requirements, prerequisites]
---

Small blocks that each do one thing. Most pages need none of them.

| You want | Use |
|---|---|
| The one thing that a reader should do | [Button](#button) |
| The newest version of your program | [Download](#download) |
| What a reader needs before the start | [Requirements](#requirements) |
| A place to ask a question | [Search field](#search-field) |
| What somebody said | [Quote](#quote) |
| A colour of your brand | [Colour](#colour) |

## Button

:::demo
:button[Get started]{href=../guide/start.md} :button[All components]{href=./index.md quiet}
:::

A page needs one button at most for the thing you want the reader to do. `quiet` is for the choice next to it. Add `download` when the link is a file, and `icon` for an [icon](./badges-and-icons.md#icons) in front of the text.

## Download

:download[Download Bun]{repo=oven-sh/bun}

```md
:download[Download Bun]{repo=oven-sh/bun}
:download[For Windows]{repo=owner/name file=setup.exe}
```

The button goes to the latest release on GitHub, also when a newer one comes out after you built the site. With `file` it downloads that file, which needs the same name in every release. `icon` and `quiet` work here too. Leave out `repo` when the pages are in the same repository as the program.

## Requirements

::::demo
:::requires[Java 21, 200 MB of memory]
A computer that is always on is enough.
:::
::::

Put it above the steps of an installation or a tutorial. The text inside is optional.

## Search field

:::demo
::search-field[What do you want to know?]
:::

It opens the same search as the button in the header. Use it once, on a page where people arrive with a question, such as the [front page](../guide/landing-page.md) of a help center. Without a text it says "Search the docs", in the language of the page.

## Quote

::::demo
:::quote[Ada Brightwell]{role="Support lead at a theatre"}
New colleagues find the answer themselves now, and we find out which page is missing.
:::
::::

| Option | What it does |
|---|---|
| `role` | Who the person is |
| `image` | A square picture |
| `href` | A link for the name |

## Colour

A click copies the value. Every way to write a colour in CSS works, and so does the name of a [token](../reference/04-tokens.md): `:color[--pc-accent]` follows the theme of the page.

:::demo
The accent is :color[#2359a8], on a :color[oklch(0.97 0.01 90)] background.
:::

## Change their looks

Each block has a file of its own: `Button.css`, `Requires.css`, `SearchField.css`, `Quote.css` and `Color.css`. `npx pancakemd eject Button` starts a stylesheet for the first.
