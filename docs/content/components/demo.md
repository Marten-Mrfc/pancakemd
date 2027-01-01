---
title: Demo
description: A piece of your page with the Markdown that made it, from one text.
seoTitle: "Show Markdown and its result side by side | PancakeMD"
seoDescription: "Write an example once in Markdown, and readers see the result with its source below it. For style guides and your own components."
keywords: [preview, example, playground, storybook, source, style guide]
---

:::::demo
::::demo
:::tip[Water first]
Fill the kettle before you switch it on.
:::
::::
:::::

You write the example once. The reader sees the result, and its source below it. So the two can never say something different.

## When to use it

Use it when your readers write Markdown themselves: in a guide for the people who write your docs, or for [components you made](../guide/components.md#write-a-new-component). Every example on these component pages is a demo.

To show code and what it prints, use [`:::output`](./tested-code.md#show-a-result).

## How to write it

The outer block needs one colon more than the blocks inside it. Code blocks inside work as they are.

Assistants that read the Markdown copy get only the source, because it says the same.


## Change its looks

The looks are in `Demo.css`. `npx pancakemd eject Demo` starts a stylesheet of your own.
