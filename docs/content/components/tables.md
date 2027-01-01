---
title: Tables
description: Sorting, a caption, a fixed header or check marks for a Markdown table.
seoTitle: "Sortable Markdown tables | PancakeMD"
seoDescription: "Add sorting, a caption, a sticky header or a comparison with check marks to a normal Markdown table."
keywords: [table, sort, compare, pricing, matrix, sticky header, csv]
---

::::demo
:::table[Size of a build]{sortable}
| Site | Pages | Kilobytes |
|---|---:|---:|
| Handbook | 48 | 1,204 |
| Blog | 112 | 2,890 |
| Glossary | 9 | 310 |
:::
::::

A plain Markdown table works without anything around it. Put `:::table` around it for more. The text between the brackets is the caption, and a click on a column title sorts up, then down, then back to your order.

## When to use one

A table is for values that readers look up or compare. Put what they look for in the first column.

| Your case | Use |
|---|---|
| Every row needs a sentence or more | [Fields](./fields.md), or headings |
| The size of the differences matters | [Chart](./chart.md) |
| Readers want to know which row is theirs | [Decision table](./decide.md) |
| The rows come from a file | [A component of your own](../guide/reuse.md#data) that writes the table |

## Compare plans or tools

With `compare`, the words `yes`, `no` and `partly` become marks. The first column names the rows and stays in view:

::::demo
:::table{compare}
| | Free | Home | Business |
|---|---|---|---|
| Search | yes | yes | yes |
| Own domain | no | yes | yes |
| Single sign-on | no | no | partly |
| Projects | 1 | 5 | 50 |
:::
::::

## Options

| Option | What it does |
|---|---|
| `sortable` | Column titles sort the table |
| `compare` | Marks for yes, no and partly |
| `sticky` | The header stays in view while a long table scrolls in its own box |
| `height=300` | The same, with a height you choose |

## On a phone, and read aloud

A table that is wider than the screen scrolls sideways in its own box. Leave the title of the first column empty when that column names the rows. A screen reader then reads the name of the row with each value.

## Change its looks

The looks are in `Table.css`. `npx pancakemd eject Table` starts a stylesheet of your own.
