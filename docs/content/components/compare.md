---
title: Compare
description: A slider between two versions of an image or a code block.
seoTitle: "Before and after slider in Markdown | PancakeMD"
seoDescription: "A slider between two versions of an image or a code block, written in Markdown."
---

::::demo
:::compare[Light|Dark]
![Control panel in light colours](../images/panel.png)
![Control panel in dark colours](../images/panel-dark.png)
:::
::::

The two images should have the same size and show the same thing, otherwise there is nothing to compare at the line. Two code blocks work too.

| Option | What it does |
|---|---|
| `start=30` | Where the handle starts, from 0 to 100. The middle by default |
| `orientation=vertical` | The handle moves up and down |
| `hover` | The handle follows the mouse without a click |
