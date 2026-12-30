---
title: Quotes, colours and buttons
description: A quote with a name, a colour sample, a button, a download link and a search field.
---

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

A click copies the value. Every way to write a colour in CSS works.

:::demo
The accent is :color[#2359a8], on a :color[oklch(0.97 0.01 90)] background.
:::

## Button

:::demo
:button[Get started]{href=../guide/01-start.md} :button[All components]{href=./index.md quiet}
:::

A page needs one button at most for the thing you want the reader to do. `quiet` is for the choice next to it. Add `download` when the link is a file, and `icon` for an [icon](./badges-and-icons.md#icons) in front of the text.

### The newest release

:download[Download Bun]{repo=oven-sh/bun}

```md
:download[Download Bun]{repo=oven-sh/bun}
:download[For Windows]{repo=owner/name file=setup.exe}
```

The button goes to the latest release on GitHub, also when a newer one comes out after you built the site. With `file` it downloads that file, which needs the same name in every release. `icon` and `quiet` work here too. Leave out `repo` when the pages are in the same repository as the program.

## Search field

:::demo
::search-field[What do you want to know?]
:::

It opens the same search as the button in the header. Use it once, on a page where people arrive with a question, such as the [front page](../guide/10-landing-page.md) of a help center. Without a text it says "Search the docs", in the language of the page.

## Requirements

::::demo
:::requires[Java 21, 200 MB of memory]
A computer that is always on is enough.
:::
::::

The text inside is optional.
