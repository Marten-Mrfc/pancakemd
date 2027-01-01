---
title: How it works
description: What happens between the files you write and the page your reader sees, and which part is yours.
seoTitle: "How PancakeMD builds a docs site from Markdown | PancakeMD"
seoDescription: "What PancakeMD does with your Markdown files: what a build makes, what runs in the browser, and which parts of the site are yours to change."
keywords: [architecture, concepts, static site generator, ssg, hydration, mental model]
---

PancakeMD reads a folder of Markdown and writes a folder of web pages. Everything happens on your computer or your build server. After that there is nothing left to run.

```mermaid title="From your files to your reader"
flowchart LR
  A["content/"] --> C[pancakemd build]
  B["components/, config"] -.-> C
  C --> D["dist/"]
  D --> E[Any web host]
  E --> F[Your reader]
```

Only `content/` has to be there. Most sites begin with nothing else.

## What a build makes

One page of yours becomes more than one file:

:::table
| In `dist/` | For |
|---|---|
| `guide/install/index.html` | Readers. All text is in it, also without JavaScript |
| `guide/install.md` | [AI assistants](./ai.md), which read Markdown better than web pages |
| `_pancakemd/` | Scripts, styles and smaller pictures |
| `search/` | The search index, in small pieces |
| `sitemap.xml`, `robots.txt`, `llms.txt` | Search engines and AI crawlers |
:::

There is no database and no server program. That is why the folder works on any host, and why a visit costs next to nothing. [Cloudflare](./cloudflare.md) can add a small program in front, if you want what it does.

## What runs in the browser

The text needs no script. Scripts do what only a browser can: open the search, switch a tab, copy a command. A page loads only the scripts of components that are on it, so a page with plain text stays at 7 to 8 kB of JavaScript.

Components are written in TSX, which looks like React. They run once, during the build, and become HTML. No framework goes to your reader, so there is no state and there are no hooks. What has to move gets a [small script](./scripts.md).

## While you write

`pancakemd dev` makes a page when you open it, and sends what changed to your browser when you save. It shows drafts, and a mistake appears on the screen with its file and line.

| | `dev` | `build` |
|---|---|---|
| Pages | The one you look at | All of them |
| Drafts | Shown | Left out |
| Pictures | The original | Smaller WebP versions |
| A mistake | On the screen | In the terminal, and with `--strict` the build stops |

## What is yours, and what stays ours

The theme lives in the package. Nothing of it is copied into your project, so an update improves every part that you did not change.

:::columns
**Yours**

Your pages, pictures and settings, and each file in `components/`. They are ordinary files in your repository.

---

**From the package**

The header, sidebar, search and every component. You replace one by giving a file [the same name](./components.md).
:::

There are three steps, from little work to much. Take the first that does what you need:

1. A [style token](./styles.md), such as your own colour. One line.
2. An [addition](./components.md#add-to-a-part-of-the-page) above or below a part. One small file.
3. Your [own version](./components.md#put-something-around-a-default) of a part. You maintain it from then on.

## Words in these docs

- **Page**: one Markdown file, with its own address.
- **Section**: a folder directly in `content/`. It has its own sidebar.
- **Component**: a block with a look of its own, such as tabs or a chart.
- **Directive**: a component written with colons, such as `:::tip`.
- **Part**: a component around your text, such as the header or the footer.

The [glossary](../glossary/index.md) has the others. Dotted words on a page explain themselves when you point at them.

## Why it is fast

The engine that reads Markdown, colours code and makes the search index is written in Rust. It keeps every page that did not change since the last build. How that compares with other tools is in the [benchmarks](../reference/07-benchmarks.md).
