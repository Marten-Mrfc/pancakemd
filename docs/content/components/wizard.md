---
title: Wizard
description: Asks a few questions and ends with the advice that fits the answers.
seoTitle: "Decision wizard in Markdown | PancakeMD"
seoDescription: "Ask readers a few questions and end with the advice that fits, written as a nested Markdown list."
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

A wizard needs at least two questions that depend on each other. For a single choice, [tabs](./tabs.md) or a table show everything at once.

## Writing the list

- One item at the top is the first question. With several items at the top, the title is the question.
- `Answer → Next question` has its answers in a nested list.
- `Answer → Advice` ends the path. The advice can hold links, code blocks and lists.
- `->` works like `→`.

An answer that leads nowhere gives a warning in the terminal.

## Linking to a result

"Copy link" below the advice gives an address such as [`#report=no.yes`](#report=no.yes), which opens the wizard at that result. The first part is the name you give it with `{#report}`.

Add `persist` to remember the answers until the reader closes the tab: `:::wizard[Title]{persist}`.
