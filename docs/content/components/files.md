---
title: File tree
description: Folders and files, drawn from a nested list.
seoTitle: "File tree in Markdown | PancakeMD"
seoDescription: "Draw a folder structure from a nested Markdown list, with comments, folders that open and links to the pages about a file."
keywords: [file tree, folder structure, directory, project layout]
searches: [file tree]
---

::::demo
:::files
- my-docs/
  - content/
    - **index.md** The home page
    - guide/
      - install.md
      - …
  - package.json
:::
::::

Show the files that matter, and write `…` for the rest. A click on a file copies its path.

| You write | You get |
|---|---|
| A name that ends in `/`, or has a list below it | A folder that opens and closes |
| Text after the first space | A comment beside the name |
| `**index.md**` | A name that stands out |
| `` `my file.md` `` | A name with a space in it |
| `[config.ts](./config.md)` | A link to the page that explains the file |

## With links and closed folders

::::demo
:::files[Settings]{depth=1}
- docs/
  - [pancakemd.config.ts](../reference/01-config.md) — Only if you want to change something
  - components/
    - Aside.css — Your own look for one component
:::
::::

## Options

| Option | What it does |
|---|---|
| `depth=1` | How many levels are open at the start. Default: all |
| A title between brackets | Name of the tree for screen readers |

To show what is inside one of the files, use a [code block](./code-blocks.md) with a `title`.

## Change its looks

The looks are in `FileTree.css`. `npx pancakemd eject FileTree` starts a stylesheet of your own.
