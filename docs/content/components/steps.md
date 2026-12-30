---
title: Steps
description: Numbers a procedure, and lets readers tick off what they have done.
seoTitle: "Step-by-step instructions in Markdown | PancakeMD"
seoDescription: "Number a procedure in Markdown with headings or a plain list, and let readers tick off the steps they have done."
---

:::demo
<Steps>

1. Download the archive.
2. Put it in `/opt/app`.
3. Start it with :cmd[./app start].

</Steps>
:::

It is a normal numbered list with `<Steps>` around it. Indent a code block, an image or an aside by three spaces to make it part of a step.

## Tick off

:::demo
<Steps checkable>

1. Stop the server.
2. Copy the new files over the old ones.
3. Start the server again.

</Steps>
:::

The reader clicks a number when that step is done. Their browser remembers it.

## Steps with headings

Long steps can have headings instead of a list. They are in the table of contents, and each has its own address.

::::demo
:::steps

### Make a backup

Export the database to a file.

### Run the upgrade

This takes about a minute.

:::
::::

## Continue after a break

The list keeps the number you write, so start the second part with `4.`. With headings, use `:::steps{start=4}`.
