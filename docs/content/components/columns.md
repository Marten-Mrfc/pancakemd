---
title: Columns
description: Short texts side by side, and below each other on a phone.
seoTitle: "Columns in Markdown | PancakeMD"
seoDescription: "Put two or more pieces of Markdown side by side, and below each other on a phone."
keywords: [columns, grid, side by side, layout]
---

::::demo
:::columns
**On your own server.** You keep the data, and do the updates.

---

**Hosted.** Ready in a minute, and paid per month.
:::
::::

A line with `---` starts the next column. Two to four columns fit.

## When to use them

Columns suit two or three short texts of about the same length, which readers want to see at the same time.

| Your case | Use |
|---|---|
| Links to other pages | [Cards](./cards.md) |
| Alternatives of which a reader needs one | [Tabs](./tabs.md) |
| The same facts about several things | A [table](./tables.md) |
| Two versions of a picture | [Compare](./compare.md) |

## With other blocks inside

When a column holds blocks of its own, write each column out. Every level around a block has one colon more:

::::::demo
:::::columns
::::column
```toml
port = 8080
```
::::
::::column
:::tip
Any free port works.
:::
::::
:::::
::::::

`<Columns>` and `<Column>` do the same as tags.

## Change its looks

The looks are in `Columns.css`. `npx pancakemd eject Columns` starts a stylesheet of your own.
