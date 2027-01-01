---
title: Config
description: Options for the whole site, all of them optional.
seoTitle: "All config options | PancakeMD"
seoDescription: "Every option of pancakemd.config.ts with its type and default, from the title and logo to search, versions and languages."
keywords: [settings, site title, logo, favicon]
---

Without a config file, the title and description come from `package.json`, and pages from `content/`. Add one when you need more:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Lantern",
	site: "https://docs.example.com",
});
```

A `pancakemd.config.json` with the same options works too. With this first line, your editor completes and explains them:

```json title="pancakemd.config.json"
{
	"$schema": "./node_modules/pancakemd/config.schema.json",
	"title": "Lantern"
}
```

A wrong value stops the start, and so does a missing name inside an option, such as `links` with `url` where `href` should be. A name that PancakeMD does not know, and can do without, is only a warning and has no effect. Both messages say what was expected and on which line, and all mistakes show at once.

## Site

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="title, description, site, base"}

## Look

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="nav, logo, look, links, footer, announcement, editLink"}

More about [`nav`](../guide/03-navigation.md#changing-the-sidebar-in-the-config).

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

More about [steering the search](../guide/11-search.md) and [printed quotes](../guide/02-writing.md#quotes-and-dashes).

## Code

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="code"}

More about [links from code](../components/code-blocks.md#links-from-code).

## API pages

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="api"}

More about [documenting an API](../guide/12-api.md).

## Publishing

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="redirects, cloudflare, socialImages, feedback, printPage, offline, inlineStyles, head"}

## Search engines and AI

[AI assistants](../guide/19-ai.md) explains what each of these does, and [which to use to keep AI or search engines out](../guide/19-ai.md#who-may-read-your-site).

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="searchEngines, aiCrawlers, webmcp, browserAi, agentCatalog, indexNow, assistants"}

## Files

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="content, out, components, extends, variables, styles, directives, fields, port"}

More about [`extends`](../guide/16-sharing.md).

## Checks of your texts

For `pancakemd check --coverage`:

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="covers"}

::options{from="../../../packages/pancakemd/src/types.ts#CoverageSource"}

For `pancakemd check --writing`:

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="writing"}

::options{from="../../../packages/pancakemd/src/types.ts#WritingOptions"}

## Languages and versions

::options{from="../../../packages/pancakemd/src/types.ts#UserConfig" only="languages, text, versions"}

More about [languages](../guide/13-languages.md) and [versions](../guide/14-versions.md).
