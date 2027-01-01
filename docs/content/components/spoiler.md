---
title: Spoiler
description: A section that stays hidden until a reader decides to open it.
seoTitle: "Spoiler in Markdown | PancakeMD"
seoDescription: "Hide a dangerous step or the answer to an exercise in Markdown, with the reason on a card, until a reader decides to open it."
keywords: [hide, reveal, answer, solution, exercise, dangerous]
---

::::demo
:::spoiler[Remove the lock file yourself]{reason="Do this only when no other Git command is running. Two at the same time can damage the repository." button="Show the command" variant=warning}
```sh
rm .git/index.lock
```
:::
::::

The card says what is inside, and why it is hidden.

## When to use it

Use it to make a reader stop and think: before a step that most people should not take, or before the answer to an exercise.

| Your case | Use |
|---|---|
| The text is only long | [Details](./details.md), which takes one line |
| Readers must know the danger, and do the step | [Aside](./asides.md) with `danger` |
| A question with answers to choose from | [Quiz](./quiz.md) |

## Options

| Option | What it does |
|---|---|
| `reason` | A sentence below the title that says why the section is hidden |
| `button` | Text on the button. Default: "Show it" |
| `hide` | Text to close it again. Default: "Hide again" |
| `variant` | `neutral`, `info`, `warning` or `danger` |
| `open` | Starts open |
| `#name` | An id for links, as in `:::spoiler[Title]{#name}` |

A link to a heading inside opens the section, and so does the search of the browser.


## Change its looks

The looks are in `Spoiler.css`. `npx pancakemd eject Spoiler` starts a stylesheet of your own.
