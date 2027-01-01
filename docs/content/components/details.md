---
title: Details
description: Text behind a title, closed until someone opens it.
seoTitle: "Collapsible sections in Markdown | PancakeMD"
seoDescription: "Hide text behind a title until a reader opens it, for a list of questions or for details that most people can skip."
keywords: [collapse, accordion, toggle, faq, questions, disclosure]
searches: [collapse, accordion]
---

::::demo
:::details[Why does the first start take longer?]
The first start builds the search index. After that, only changed files are read.
:::
::::

## When to use it

Use it for what a few readers need, and say in the title what is inside. Many people do not open it, so never put a step or a warning there.

| Your case | Use |
|---|---|
| Everybody has to read it | Normal text |
| Readers should think before they open it | [Spoiler](./spoiler.md) |
| One of several variants | [Tabs](./tabs.md) |
| Long code in the middle of a text | `collapse` on the [code block](./code-blocks.md#options) |

## A list of questions

Blocks with the same `name` take turns: opening one closes the other.

::::demo
:::details[Can I use my own domain?]{name=faq}
Yes. Point a CNAME record at the address of your project.
:::

:::details[What happens when I stop paying?]{name=faq}
The project becomes read-only. You can still download everything for a year.
:::
::::

## Options

| Option | What it does |
|---|---|
| `open` | Starts open |
| `id=name` | Lets you link to it with `#name`. The link opens it |
| `icon` | An [icon](./badges-and-icons.md#icons) before the title |
| `name=group` | Only one block with the same name is open at a time |

The `<details>` of HTML works too, as on GitHub.

## Search and print

The search of the site finds text in a closed block. On paper every block is open.

## Change its looks

The looks are in `Details.css`. `npx pancakemd eject Details` starts a stylesheet of your own.
