---
title: Steps
description: A numbered procedure, in which readers can tick off what they have done.
seoTitle: "Step-by-step instructions in Markdown | PancakeMD"
seoDescription: "Number a procedure in Markdown with headings or a plain list, and let readers tick off the steps they have done."
keywords: [procedure, tutorial, numbered list, how-to, instructions]
---

:::demo
<Steps>

1. Download the archive.
2. Put it in `/opt/app`.
3. Start it with :cmd[./app start].

</Steps>
:::

It is a normal numbered list with `<Steps>` around it. Indent a code block, a picture or an aside by three spaces to make it part of a step.

## When to use it

Use steps when the order matters. A good step starts with a verb, holds one action, and says what the reader sees when it worked.

| Your case | Use |
|---|---|
| The order does not matter | A list, or a [checklist](./checklist.md) |
| Each step needs a page of text | [Headings](#long-steps), or a page for each |
| The next step depends on an answer | [Wizard](./wizard.md) |

## Let readers tick them off

For a procedure that takes a while, or that people leave and come back to:

:::demo
<Steps checkable>

1. Stop the server.
2. Copy the new files over the old ones.
3. Start the server again.

</Steps>
:::

A click on a number marks the step as done. The browser of the reader remembers it, and nothing is sent.

## Long steps

Steps can have headings instead of a list. They are then in the table of contents, and each has its own address:

::::demo
:::steps

### Make a backup

Export the database to a file.

### Run the upgrade

This takes about a minute.

:::
::::

## Options

| Option | What it does |
|---|---|
| `checkable` | Readers can tick off the steps |
| `start=4` | Where the numbers start, for steps with headings. A list keeps the numbers that you write |

## Change its looks

The looks are in `Steps.css`. `npx pancakemd eject Steps` starts a stylesheet of your own.
