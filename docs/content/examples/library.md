---
title: Code library
description: Install, guides, reference, changelog and blog for a TypeScript package.
seoTitle: "Library documentation example | PancakeMD"
seoDescription: "A complete example of documentation for a TypeScript package: install, guides, reference, changelog and blog. Open it or start from it."
order: 1
---

Kettle is a made-up job queue. This is the shape most packages need: a front page with code, a short guide, a reference, a changelog and a blog.

[![Front page with a title, an install command and a code block](../images/example-library.png){frame dark=../images/example-library-dark.png}](https://pancakemd.com/demo/library/)

:button[Open the example]{href=https://pancakemd.com/demo/library/}

## What to look at

| On the site | Made with |
|---|---|
| [An install page that fills in your own values](https://pancakemd.com/demo/library/guide/install/) | [Try it](../components/try.md), [terminal replay](../components/replay.md) |
| [Code with numbered notes](https://pancakemd.com/demo/library/guide/first-job/) | [Code blocks](../components/code-blocks.md#notes) |
| [The life of a job as a drawing, and a log with filters](https://pancakemd.com/demo/library/guide/job-states/) | [Flow](../components/flow.md), [logs](../components/logs.md) |
| [A walk through a test](https://pancakemd.com/demo/library/guide/testing/) | [Tour](../components/tour.md) |
| [A chart, and a list to tick off before going live](https://pancakemd.com/demo/library/guide/production/) | [Chart](../components/chart.md), [checklist](../components/checklist.md) |
| [Options read from the TypeScript code](https://pancakemd.com/demo/library/reference/queue/) | [Fields](../components/fields.md) |
| [Code that changes from version 1 to 2](https://pancakemd.com/demo/library/blog/kettle-2/) | [Code groups](../components/code-groups.md#versions-of-the-same-code) |
| [A changelog you can filter](https://pancakemd.com/demo/library/changelog/) | [Changelog](../components/changelog.md) |
| [Posts with authors, tags and a feed](https://pancakemd.com/demo/library/blog/) | [Blog](../guide/15-blog.md) |

## Start from it

```npm
npx pancakemd new my-docs --example library
cd my-docs
npm install
npm run dev
```

Change the name in `pancakemd.config.ts` and replace the pages with yours:

:::files
- my-docs/
  - components/
    - theme.css The colour
  - content/
    - blog/
      - index.md
      - kettle-2.md
      - one-table.md
      - safe-to-repeat.md
    - data/
      - authors.yml Who writes the blog
      - tags.yml
    - glossary/
      - index.md Words that explain themselves
    - guide/
      - first-job.md
      - index.md
      - install.md
      - job-states.md
      - production.md
      - retries.md
      - scheduling.md
      - testing.md
    - reference/
      - cli.md
      - index.md
      - kettle.txt What `kettle --help` prints
      - queue-options.ts The options list is made from this code
      - queue.md
      - work.md
    - changelog.md In the format of Keep a Changelog
    - index.md The front page
  - package.json Written by `pancakemd new`
  - pancakemd.config.ts Name, menu, order of the guide, links in code
:::

## How it is made

The front page is Markdown with `layout: home`. `::options` in `queue.md` reads the types from the file beside it, so the list can't fall behind the code.

::::code-group[Files of the example]
```ts file="../../../packages/pancakemd/examples/library/pancakemd.config.ts" title="pancakemd.config.ts"
```

```md file="../../../packages/pancakemd/examples/library/content/index.md" title="content/index.md"
```

```md file="../../../packages/pancakemd/examples/library/content/guide/first-job.md" title="content/guide/first-job.md"
```

```md file="../../../packages/pancakemd/examples/library/content/reference/queue.md" title="content/reference/queue.md"
```

```md file="../../../packages/pancakemd/examples/library/content/blog/kettle-2.md" title="content/blog/kettle-2.md"
```
::::
