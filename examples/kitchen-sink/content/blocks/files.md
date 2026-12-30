---
title: File tree
description: Folders and files, written as a list.
---

:::files
- lantern/
  - **lantern.toml** The only file you have to edit
  - drivers/
    - hue.ts
    - ikea.ts
  - rooms/
    - kitchen.json
    - …
  - package.json
  - README.md
:::

A click on a file copies its path. The arrow keys move through the tree.

## Options

### Folded, with links

:::files[Source code]{depth=1}
- src/ — Everything that is compiled
  - scheduler/
    - sunset.rs — Works out when the sun sets
  - [main.rs](./index.md) — Links to its explanation
- tests/ — One file per command
  - status.rs
:::

## Awkward cases

:::files
- `my file with spaces.txt` In backticks
- .env
- .gitignore
- an-empty-folder/
- a-file-name-that-is-much-longer-than-anyone-would-like-but-exists-anyway.generated.config.production.json with a comment that is long as well
- Dockerfile
- photo.png
- backup.tar.gz
:::
