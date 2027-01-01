---
title: Roadmap
description: What is planned, in progress and done, in columns.
seoTitle: "Roadmap in Markdown for your docs | PancakeMD"
seoDescription: "Write a public roadmap as a Markdown list, and show it as a board with columns, progress and links to your issues."
keywords: [roadmap, kanban, board, planned, progress, plans, milestones]
---

::::demo
:::roadmap
- In progress
  - **Groups of lamps** Switch a whole room at once. :badge[2.5]
    - [x] Give a group a name
    - [x] Switch a group
    - [ ] One schedule for a group
- Planned
  - **Scenes** Remember how a room is set, and bring it back with one button.
  - **Motion sensors** The hall goes on when you come home.
- Done
  - **Sunset schedules** Follow the sun, wherever you are.
:::
::::

`npx pancakemd add roadmap` makes a page with it.

## When to use it

Use it to show readers what is coming, and that there is somebody at work.

| Your case | Use |
|---|---|
| Changes in a version that is out | A [changelog](./changelog.md) |
| Steps that a reader follows | [Steps](./steps.md) |
| Who does what, and when | An issue or a project tool. This list does not change by itself |

## How to write it

It is a list with a list below each item. The outer items are the columns, in your order. In a plan, the bold text or the link at the start is the title.

| You write | You get |
|---|---|
| `Planned`, `In progress` or `Done` | The icon and colour of that state. `Next`, `Now` and `Shipped` work too, and so do the words in [the language of your site](../guide/languages.md) |
| Another name | A column with a plain circle |
| `- [x]` and `- [ ]` below a plan | A bar that shows how far it is. The steps open with a click |
| `- ` below a plan | Short notes |
| `[Scenes](https://github.com/…)` as the title | A link to where people can talk about it |
| `:badge[2.5]` | The version that it comes in |

A column with finished work shows the first five, and the others behind a button. Put the newest one first.

## For every reader

Columns stand below each other on a phone. Every plan has an address of its own, such as `#plan-scenes`, to link to from an issue or a post. Without scripts everything works, and assistants read it as the list that you wrote.

## Change its looks

The looks are in `Roadmap.css`. `npx pancakemd eject Roadmap` starts a stylesheet of your own.
