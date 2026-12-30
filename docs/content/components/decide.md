---
title: Decision table
description: Turns a table of options into a few questions, and shows the row that fits.
---

::::demo
:::decide[Which plan do you need?]
| Users | Own domain | Take |
|---|---|---|
| up to 10 | no | Free |
| up to 10 | yes | Team |
| 11 to 50 | - | Team |
| more | - | Business |
:::
::::

Every column is a question, except the last one, which holds the advice. The answers come from the cells, in the order you write them. A dash fits every answer, and `up to 10, 11 to 50` fits both.

Rows that no longer fit fade. When one row is left, it lights up and its advice shows above the table. An answer that would leave no row is crossed out.

Without scripts, in print and in the Markdown copy of the page it is a normal table.

## When to use it

Use it for two to four questions that a reader can answer at once. For questions that depend on each other, use a [wizard](./wizard.md). To compare what every option can do, use a [table](./tables.md) with `compare`.
