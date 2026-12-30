---
title: File tree
description: Draws folders and files from a nested list.
seoTitle: "File tree in Markdown | PancakeMD"
seoDescription: "Draw a folder structure from a nested Markdown list, with comments, folders that open and links to the pages about a file."
---

::::demo
:::files
- my-docs/
  - content/
    - **index.md** The home page
    - guide/
      - 01-install.md
      - …
  - package.json
:::
::::

A name that ends in `/`, or has a list under it, is a folder. The text after the first space is a comment, and a bold name stands out. Put a name with spaces in backticks. A click on a file copies its path.

## Options

| Option | What it does |
|---|---|
| `depth=1` | How many levels are open at the start. Default: all |
| A title between brackets | Name of the tree for screen readers |

A file can link to the page that explains it:

::::demo
:::files[Settings]{depth=1}
- docs/
  - [pancakemd.config.ts](../reference/01-config.md) — Only if you want to change something
  - components/
    - Aside.css — Your own look for one component
:::
::::
