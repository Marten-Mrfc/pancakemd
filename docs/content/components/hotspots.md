---
title: Hotspots
description: Numbered pins on a screenshot, with a short text for each.
seoTitle: "Annotated screenshots in Markdown | PancakeMD"
seoDescription: "Put numbered pins on a screenshot, with a short text for each, written as a Markdown list."
---

::::demo
:::hotspots[The control panel]
![Control panel with a menu and four lamps](../images/panel.png)

1. [12%, 34%] **Rooms**: lamps grouped by room.
2. [50%, 43%] **Level**: drag to change the brightness.
3. [66%, 24%] **Colour**: shows what the lamp does right now.
:::
::::

The two numbers are the distance from the left and from the top of the image. To find them, hold Alt in `pancakemd dev` and click the image: the position is copied.

A screenshot with a `dark` version works too: `![The control panel](./panel.png){dark=./panel-dark.png}`. The pins stay on the same places.

On a phone the texts stand in a list below the image, and a tap on a pin marks its line. `legend=visible` shows that list on every screen. `numbers=false` draws dots instead of numbers.
