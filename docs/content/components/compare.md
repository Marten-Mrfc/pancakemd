---
title: Compare
description: A slider between two versions of an image or a code block.
seoTitle: "Before and after slider in Markdown | PancakeMD"
seoDescription: "A slider between two versions of an image or a code block, written in Markdown."
keywords: [before after, slider, diff image, comparison]
---

::::demo
:::compare[Light|Dark]
![Control panel in light colours](../images/panel.png)
![Control panel in dark colours](../images/panel-dark.png)
:::
::::

Drag the line, or move it with the arrow keys.

## When to use it

Use it for two pictures of the same size that show the same thing, such as before and after, or light and dark. Otherwise there is nothing to compare at the line.

| Your case | Use |
|---|---|
| The pictures have another size or subject | [Columns](./columns.md) |
| A few lines of code changed | [Diff](./code-blocks.md#diffs) |
| A light and a dark version of one screenshot | [`dark=`](../guide/images.md#caption-size-and-dark-theme), which shows the one that fits the page |

Two code blocks work too. The words between the brackets, with a `|` between them, name the two sides.

## Options

| Option | What it does |
|---|---|
| `start=30` | Where the line starts, from 0 to 100. The middle by default |
| `orientation=vertical` | The line moves up and down |
| `hover` | The line follows the mouse without a click |

## Change its looks

The looks are in `Compare.css`. `npx pancakemd eject Compare` starts a stylesheet of your own.
