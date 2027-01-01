---
title: Decision table
description: A table of options, turned into a few questions that lead to one row.
seoTitle: "Decision table in Markdown | PancakeMD"
seoDescription: "Turn a Markdown table of options into a few questions. Readers answer them, and see the row that fits."
keywords: [decision table, chooser, recommendation, pick, selector]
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

Every column is a question, except the last one, which holds the advice. Rows that no longer fit fade. When one row is left, its advice shows above the table.

## When to use it

Use it for two to four questions that a reader can answer at once. People who would rather read the table can do that too.

| Your case | Use |
|---|---|
| A question depends on an earlier answer | [Wizard](./wizard.md) |
| Readers compare what every option can do | [Table with `compare`](./tables.md#compare-plans-or-tools) |
| One choice changes the text of the page | [Text for some readers](./audience.md) |

## How to write it

The answers come from the cells, in the order in which you write them.

| In a cell | Means |
|---|---|
| `yes` | One answer |
| `up to 10, 11 to 50` | Both answers fit |
| `-` | Every answer fits |

An answer that would leave no row is crossed out, so nobody ends without advice.

## For every reader

Without scripts, on paper and in the Markdown copy of the page it is a normal table.


## Change its looks

The looks are in `Decide.css`. `npx pancakemd eject Decide` starts a stylesheet of your own.
