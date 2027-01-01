---
title: Hotspots
description: Numbered pins on a screenshot, with a short text for each.
seoTitle: "Annotated screenshots in Markdown | PancakeMD"
seoDescription: "Put numbered pins on a screenshot, with a short text for each, written as a Markdown list."
keywords: [screenshot, annotate, pins, markers, callouts, image map]
---

::::demo
:::hotspots[The control panel]
![Control panel with a menu and four lamps](../images/panel.png)

1. [12%, 34%] **Rooms**: lamps grouped by room.
2. [50%, 43%] **Level**: drag to change the brightness.
3. [66%, 24%] **Colour**: shows what the lamp does right now.
:::
::::

The two numbers are the distance from the left and from the top of the picture. You don't have to measure them: hold :kbd[Alt] in `pancakemd dev` and click the picture, and the position is copied.

## When to use it

Use pins when a reader has to find several things on one screen. Three to six pins stay readable.

| Your case | Use |
|---|---|
| One thing to point at | Crop the [screenshot](../guide/images.md) to that part |
| Things to do in an order | [Steps](./steps.md), with a picture in the step |
| What is inside a program or a system | [Diagram](./diagrams.md) |

## Options

| Option | What it does |
|---|---|
| `legend=visible` | Shows the texts as a list below the picture on every screen, and not only on a phone |
| `numbers=false` | Draws dots instead of numbers |
| A `dark` version | Write it at the picture: `![The control panel](./panel.png){dark=./panel-dark.png}`. The pins stay on the same places |

## For every reader

On a phone the texts stand in a list below the picture, and a tap on a pin marks its line. The pins are buttons, so :kbd[Tab] reaches them. The Markdown copy has the list.


## Change its looks

The looks are in `Hotspots.css`. `npx pancakemd eject Hotspots` starts a stylesheet of your own.
