---
title: Compared with other tools
description: What PancakeMD does differently from Docusaurus, VitePress, Starlight, MkDocs and Zensical, and when one of those suits you better.
seoTitle: "Docusaurus and VitePress alternatives compared"
seoDescription: "PancakeMD next to Docusaurus, VitePress, Starlight, Material for MkDocs and Zensical: what is built in, how fast each one is, and when to pick another."
keywords: [alternative, versus, docusaurus, vitepress, starlight, mkdocs, zensical, choose]
---

All of these turn Markdown into a documentation site, and all of them are free. They differ in what you get without plugins, in what your own components are written in, and in speed.

We make PancakeMD, so check what matters to you with the links on this page.

## In short

- **You want to write and be done**: PancakeMD has search, versions, languages, a blog, API pages and `llms.txt` in one package, and works without a config file.
- **You want React or Vue on your pages**: take [Docusaurus](https://docusaurus.io/docs) or [VitePress](https://vitepress.dev/guide/what-is-vitepress). Components in PancakeMD become HTML during the build, and only small scripts run in the browser.
- **Your site is part of an Astro project**: take [Starlight](https://starlight.astro.build).
- **You document Python code**: take [Zensical](https://zensical.org) with mkdocstrings, which reads your docstrings.
- **You need a tool that many teams have used for years**: take Docusaurus. PancakeMD is new, and until 1.0 an update can rename an option.

## What is built in

| | PancakeMD | Docusaurus | VitePress | Starlight | Zensical |
|---|---|---|---|---|---|
| Your own components | TSX, without a framework in the browser | React | Vue | Astro | Templates in HTML |
| Search | yes, on from the start | [Algolia](https://docusaurus.io/docs/search), or a plugin | [yes](https://vitepress.dev/reference/default-theme-search), after one setting | [yes](https://starlight.astro.build/guides/site-search/), on from the start | [yes](https://zensical.org/docs/setup/search/), on from the start |
| Older versions | [from Git tags](./14-versions.md) | [copies in a folder](https://docusaurus.io/docs/versioning) | not built in | [plugin](https://github.com/HiDeoo/starlight-versions) | [with mike](https://zensical.org/docs/compatibility/mkdocs/mike/) |
| Languages | [yes](./13-languages.md) | [yes](https://docusaurus.io/docs/i18n/introduction) | [yes](https://vitepress.dev/guide/i18n) | [yes](https://starlight.astro.build/guides/i18n/) | [a menu](https://zensical.org/docs/setup/language/) between sites |
| Pages from OpenAPI | [yes](./12-api.md) | [plugin](https://github.com/PaloAltoNetworks/docusaurus-openapi-docs) | [plugin](https://vitepress-openapi.vercel.app/) | [plugin](https://github.com/HiDeoo/starlight-openapi) | [planned](https://zensical.org/roadmap/) |
| Blog | [yes](./15-blog.md) | [yes](https://docusaurus.io/docs/blog) | [build your own list](https://vitepress.dev/guide/data-loading) | [plugin](https://github.com/HiDeoo/starlight-blog) | [yes](https://zensical.org/docs/compatibility/mkdocs/plugins/) |
| `llms.txt` | [yes](./19-ai.md) | [plugin](https://rachfop.github.io/docusaurus-plugin-llms) | [plugin](https://github.com/okineadev/vitepress-plugin-llms) | [plugin](https://delucis.github.io/starlight-llms-txt/) | [yes](https://zensical.org/docs/compatibility/mkdocs/plugins/), as a plugin |

Read from the documentation of each tool on 30 December 2026. A plugin in this table is made by someone outside the team of the tool, except at Zensical.

## How fast they are

| | PancakeMD | Docusaurus | VitePress | Starlight | Zensical |
|---|---|---|---|---|---|
| Build 1,000 pages | 0.19 s | 13.1 s | 56.1 s | 15.3 s | 9.85 s |
| Save a text and see it | 16 ms | 0.61 s | 84 ms | 1.64 s | 1.19 s |
| First text on a slow phone | 0.39 s | 0.78 s | 1.48 s | 0.60 s | 0.76 s |
| First install | 3.09 s | 46.6 s | 8.98 s | 20.4 s | 2.18 s |

VitePress builds the 1,000 pages in 20.8 s when they have no sidebar. The [benchmarks](../reference/07-benchmarks.md) say how all this was measured, and have Hugo too. They also show where another tool is faster: Docusaurus opens the next page sooner, and Zensical is quicker with many pictures. On a small site every tool builds in a few seconds.

## If you use Material for MkDocs

Its makers build Zensical now. They [fix serious bugs and security problems](https://squidfunk.github.io/mkdocs-material/blog/2025/11/05/zensical/) in Material until 5 May 2027, and add no new features.

Zensical reads your `mkdocs.yml`, so it is the smallest step. PancakeMD [converts the site](./09-moving.md#from-mkdocs) to its own form, and does not run MkDocs plugins or Python hooks.

## Try it on your own docs

The old folder stays as it is:

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

[Moving from another tool](./09-moving.md) says what comes along and what does not.
