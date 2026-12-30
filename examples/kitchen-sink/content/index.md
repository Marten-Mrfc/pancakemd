---
title: Kitchen sink
description: Every component on its own page, with normal use, every option and the awkward cases.
---

This site is the stage PancakeMD's components are built and tested on. Each page follows the same order: normal use, options, then awkward cases.

- [Blocks](./blocks/index.md): asides, tabs, steps, collapsibles, keys and command chips
- [Interactive](./interactive/index.md): parts the reader works with
- [Code](./code/index.md): code blocks and logs
- [Reference](./reference/index.md): parameters, options and API pages
- [Layout](./layout/index.md): prose, tables, headings and long pages

## Adding a page

Put a Markdown file in the folder of your area. The browser tests, accessibility scan and screenshots find it by themselves.

```md
---
title: Name of the component
description: One sentence on what it is for.
---

Normal use comes first, without a heading.

## Options

## Awkward cases
```
