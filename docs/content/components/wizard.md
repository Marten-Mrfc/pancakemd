---
title: Wizard
description: A few questions, one after the other, that end with the advice that fits.
seoTitle: "Decision wizard in Markdown | PancakeMD"
seoDescription: "Ask readers a few questions and end with the advice that fits, written as a nested Markdown list."
keywords: [decision tree, questionnaire, troubleshooting, guide, branching]
---

::::demo
:::wizard[Where do I report this?]{#report}
- Can someone abuse it to get at data?
  - Yes → Write to **security@example.com**. Don't open an issue, because everyone can read those.
  - No → Does it also happen in the newest version?
    - Yes → Open an issue, with the steps that lead to it.
    - No → Update. The problem is already solved.
:::
::::

Readers see one question at a time, and only the questions that matter for them.

## When to use it

Use a wizard when the second question depends on the first answer. It works well for "where do I report this?" and for finding out what is broken.

| Your case | Use |
|---|---|
| All questions count for everybody | [Decision table](./decide.md) |
| There is one question | [Tabs](./tabs.md), or a [table](./tables.md) |
| Readers want to see all outcomes | [Diagram](./diagrams.md) |

## How to write it

| You write | You get |
|---|---|
| One item at the top | The first question. With several items there, the title is the question |
| `Yes → Next question`, with a nested list | An answer that leads to another question |
| `No → Advice` | The end of a path. The advice can hold links, code blocks and lists |

`->` works like `→`. An answer that leads nowhere gives a warning.

## Options

| Option | What it does |
|---|---|
| `#report` | A name, so that a link can open it at a result |
| `persist` | Remembers the answers until the reader closes the tab |

"Copy link" below the advice gives an address such as [`#report=no.yes`](#report=no.yes). Use that in an answer to a colleague or a customer.


## Change its looks

The looks are in `Wizard.css`. `npx pancakemd eject Wizard` starts a stylesheet of your own.
