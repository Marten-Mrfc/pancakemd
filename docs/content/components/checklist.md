---
title: Checklist
description: Tasks that readers tick off. Their browser remembers what is done.
---

::::demo
:::checklist[Before you publish]
- [ ] Every page has a description
- [ ] The links work
- [ ] The logo is in place
:::
::::

A normal Markdown list with `- [ ]` inside `:::checklist`. Ticks stay in the reader's own browser and are not sent anywhere.

## Options

| Option | What it does |
|---|---|
| A title between brackets | Shown above the list. Default: Checklist |
| `- [x]` | Ticked from the start |
| `id=name` | Keeps the ticks when you add another checklist above this one |

Changing the number of items clears the ticks, because they would point to other items.

For a procedure in a fixed order, use [steps](./steps.md) with `checkable`.
