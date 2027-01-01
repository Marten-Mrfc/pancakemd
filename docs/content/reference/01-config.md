---
title: Config
description: Options for the whole site, all of them optional.
seoTitle: "All config options | PancakeMD"
seoDescription: "Every option of pancakemd.config.ts with its type and default, from the title and logo to search, versions and languages."
keywords: [settings, site title, logo, favicon]
---

You can do without this file. The title and description then come from `package.json`, and the pages from `content/`. Make it when you want something else:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Lantern",
	site: "https://docs.example.com",
});
```

Most sites need three options: [`title`](#site-title), [`site`](#site-site) once the site goes online, and [`look`](#look-look) for the colours.

:::details[Write it as JSON]
A `pancakemd.config.json` takes the same options. With this first line, your editor completes and explains them:

```json title="pancakemd.config.json"
{
	"$schema": "./node_modules/pancakemd/config.schema.json",
	"title": "Lantern"
}
```
:::

:::details[What happens with a mistake]
A wrong value stops the start, and so does a missing name inside an option, such as `links` with `url` where `href` should be. A name that PancakeMD does not know, and can do without, is only a warning and has no effect. Both messages say what was expected and on which line, and all mistakes show at once.
:::

## Site

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="title, description, site, base"}

## Look

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="nav, logo, look, links, footer, announcement, editLink"}

More about [`nav`](../guide/navigation.md#another-order-than-your-folders).

```ts title="pancakemd.config.ts"
export default defineConfig({
	logo: { light: "logo.svg", dark: "logo-dark.svg" },
	links: [
		{ label: "Community", items: [{ label: "Chat", href: "https://chat.lantern.dev" }, { label: "Blog", href: "/blog/" }] },
		{ label: "GitHub", href: "https://github.com/acme/lantern", icon: "github" },
	],
	footer: { text: "Text under CC BY 4.0." },
});
```

## Features

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="search, llms, images, lastUpdated, contributors, typography, autoTerms, math"}

More about [steering the search](../guide/search.md) and [printed quotes](../guide/writing.md#quotes-and-dashes).

## Code

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="code"}

More about [links from code](../components/code-blocks.md#links-from-code), [editor themes](../components/code-blocks.md#editor-themes) and [code that runs](../components/tested-code.md#examples-that-run).

## API pages

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="api"}

More about [documenting an API](../guide/api.md).

## Publishing

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="redirects, redirectHtml, cloudflare, socialImages, feedback, printPage, offline, inlineStyles, head"}

## Search engines and AI

[AI assistants](../guide/ai.md) explains what each of these does, and [which to use to keep AI or search engines out](../guide/ai.md#who-may-read-your-site).

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="searchEngines, aiCrawlers, webmcp, browserAi, agentCatalog, indexNow, assistants"}

## Files

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="content, out, components, extends, variables, styles, directives, fields, port"}

More about [`extends`](../guide/sharing.md).

## Checks of your texts

### Writing

What [`pancakemd check --writing`](../guide/checking.md#one-tone-in-all-pages) looks for.

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="writing"}

::options{from="../../../packages/pancakemd/src/types.ts#WritingOptions"}

### Covers

The code that [`pancakemd check --coverage`](../guide/checking.md#what-no-page-explains-yet) compares with your pages.

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="covers"}

Each entry of a list is a path, or has these:

::options{from="../../../packages/pancakemd/src/types.ts#CoverageSource"}

## Languages and versions

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="languages, text, versions"}

More about [languages](../guide/languages.md) and [versions](../guide/versions.md).
