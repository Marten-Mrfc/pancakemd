---
title: Columns
description: Puts short texts side by side, and below each other on a phone.
seoTitle: "Columns in Markdown | PancakeMD"
seoDescription: "Put two or more pieces of Markdown side by side, and below each other on a phone."
---

::::demo
:::columns
**On your own server.** You keep the data, and do the updates.

---

**Hosted.** Ready in a minute, and paid per month.
:::
::::

A line with `---` starts the next column. Two to four columns fit.

## Written out

When a column holds other blocks, write each one out. Every level around a block has one colon more.

::::::demo
:::::columns
::::column
```toml
port = 8080
```
::::
::::column
:::tip
Any free port works.
:::
::::
:::::
::::::

Columns suit short texts of about the same length. For links, use [cards](./cards.md). For alternatives of which a reader needs one, use [tabs](./tabs.md).
