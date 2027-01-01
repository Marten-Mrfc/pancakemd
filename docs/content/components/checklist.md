---
title: Checklist
description: Tasks that readers tick off, and that stay ticked when they come back.
seoTitle: "Interactive checklist in Markdown | PancakeMD"
seoDescription: "Turn a Markdown task list into a checklist that readers tick off. Their browser remembers it, and nothing is sent."
keywords: [todo, tasks, task list, checkbox, progress]
---

::::demo
:::checklist[Before you publish]
- [ ] Every page has a description
- [ ] The links work
- [ ] The logo is in place
:::
::::

It is a normal task list with `:::checklist` around it. The ticks stay in the reader's own browser, and nothing is sent.

## When to use it

Use it for things that somebody checks in any order, such as before a release. It works best with one line for each task.

| Your case | Use |
|---|---|
| The order matters | [Steps with `checkable`](./steps.md#let-readers-tick-them-off) |
| It is a list of facts, and nobody ticks anything | A normal list |
| A team has to see who did what | An issue or a project tool. Ticks here are for one reader |

## Options

| Option | What it does |
|---|---|
| A title between brackets | Shown above the list. Default: Checklist |
| `- [x]` | Ticked from the start |
| `id=name` | Keeps the ticks when you add another checklist above this one |

When you add or remove a task, the ticks are cleared, because they would point to other tasks.


## Change its looks

The looks are in `Checklist.css`. `npx pancakemd eject Checklist` starts a stylesheet of your own.
