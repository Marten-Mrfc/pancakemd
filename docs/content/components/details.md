---
title: Details
description: Hides text behind a title until someone opens it, for example in a list of questions.
seoTitle: "Collapsible sections in Markdown | PancakeMD"
seoDescription: "Hide text behind a title until a reader opens it, for a list of questions or for details that most people can skip."
---

::::demo
:::details[Why does the first start take longer?]
The first start builds the search index. After that, only changed files are read.
:::
::::

## Options

| Option | What it does |
|---|---|
| `open` | Starts open |
| `id=name` | Lets you link to it with `#name` |
| `icon` | An [icon](./badges-and-icons.md) before the title |
| `name=group` | Only one block with the same name is open at a time |

::::demo
:::details[Can I use my own domain?]{name=faq}
Yes. Point a CNAME record at the address of your project.
:::

:::details[What happens when I stop paying?]{name=faq}
The project becomes read-only. You can still download everything for a year.
:::
::::
