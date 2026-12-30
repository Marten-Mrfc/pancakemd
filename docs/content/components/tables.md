---
title: Tables
description: Adds sorting, a caption, a fixed header or check marks to a Markdown table.
seoTitle: "Sortable Markdown tables | PancakeMD"
seoDescription: "Add sorting, a caption, a sticky header or a comparison with check marks to a normal Markdown table."
---

A Markdown table works as it is. When it is wider than the page, the reader can scroll it sideways. Leave the title of the first column empty when that column names the rows: a screen reader then reads the name of the row with each value. Put `:::table` around a table for more.

::::demo
:::table[Size of a build]{sortable}
| Site | Pages | Kilobytes |
|---|---:|---:|
| Handbook | 48 | 1,204 |
| Blog | 112 | 2,890 |
| Glossary | 9 | 310 |
:::
::::

The text between the brackets is the caption. A click on a column title sorts up, then down, then back to your order.

## Compare

With `compare`, the words `yes`, `no` and `partly` become marks, and the first column names the rows and stays in view.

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
