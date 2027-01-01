---
title: Search
description: What readers can type, and how to steer the results.
seoTitle: "Built-in search for documentation | PancakeMD"
seoDescription: "Full-text search that forgives typing mistakes and runs in the browser. There is no service to pay for, and nothing readers type is sent."
keywords: [command palette, synonyms, boost, algolia, docsearch, fuzzy]
---

Search is there from your first page, and needs no setup. Try it, for example with `shedule` or `max_level`:

::search-field

It opens with :kbd[Mod+K] or :kbd[/]. Text that is selected on the page is filled in. The index is a set of plain files in your site, so there is no service to run, and nothing that readers type leaves their browser.

![The search window: "shedule" finds the pages about schedules](../images/feature-search.png){frame dark=../images/feature-search-dark.png}

## What readers can type

| Typed | Finds |
|---|---|
| `lamps` | Pages with "lamp", "lamps" or a longer word that starts the same |
| `shedule` | "schedule", with a line that says so |
| `dimLamp`, `max_level`, `C#` | Names in code, whole or in part |
| `creche` | "crèche" |
| `port` | The option `port` in a [list of fields](../components/fields.md), with a link straight to it |
| `how do I dim a lamp?` | The pages that have most of it. Words such as "how" and "I" do not count |
| `>` | Actions, such as another theme or language, or copying the page as Markdown |
| `#` | Headings on the current page |

Plurals and verb endings are matched in English and Dutch. Chinese, Japanese and Thai text is found too. When results come from several sections, buttons under the box limit them to one.

## Help a page to be found

A title counts most, then headings, then text, then code. So a clear title does more than any setting. When readers use other words than you do, add those:

```yaml
---
title: Signing in
keywords: [login, password]
boost: 2
---
```

`boost` above 1 moves the page up, and below 1 down. `search: false` leaves it out.

## See what readers find

Ask the search of your site from the terminal:

```sh
npx pancakemd search "put it online"
```

You get the pages in the order that readers see, each with its file. Is the right page too low, or missing? Add the words to its title, a heading or its `keywords`.

Then write in the page what should lead to it, so that it stays that way:

```yaml
---
title: Publishing
keywords: [deploy, put it online]
searches: [deploy, put it online, github pages]
---
```

`npx pancakemd check --search` tries all of these, and the title of every page. It reports the pages that are not among the first three results.

## Words that mean the same

For words that mean the same on your whole site:

```ts title="pancakemd.config.ts"
export default defineConfig({
	search: {
		synonyms: [["login", "signin"], ["delete", "remove"]],
	},
});
```

The `aliases` of a term in your [glossary](../components/glossary.md) count as well.

## Hear what was not found

A search without results is a page that is missing. With `report`, it offers a link to tell you:

```ts title="pancakemd.config.ts"
export default defineConfig({
	search: {
		report: "https://github.com/you/docs/issues/new?title=Search:%20{query}",
	},
});
```

## Add an action

An element with `data-pc-action` becomes an action under `>`. Choosing it clicks the element:

```html
<button data-pc-action="Start the tour">Tour</button>
```

## Use your own search service

Do you have hosted search already? Keep it behind the same box:

```ts title="components/Search.client.ts"
import { searchWith } from "pancakemd/theme/Search.client";

export default searchWith(async (text) => {
	const response = await fetch(`https://search.example.com/?q=${encodeURIComponent(text)}`);
	const { hits } = await response.json();
	return hits.map((hit) => ({ title: hit.title, url: hit.url, text: hit.summary }));
});
```

A result can also have a `trail`, such as `["Guide", "Setup"]`, and `sections` with a `heading`, `url` and `text` each. What readers type then goes to that service. Recent pages, actions and headings keep working.

:::details[When / gets in the way]
Readers who speak to their computer can set off :kbd[/] by accident. They turn it off themselves: type `>` and choose "Turn off the / shortcut".
:::

## Link to a search

An address with `?search=` opens the search box with that word, for a link in an error message, a mail or an app:

```text
https://docs.example.com/?search=install
```

The same works from the address bar. Chrome adds a site that somebody has visited to its [site searches](https://support.google.com/chrome/answer/95426), and they can turn it on there. Your site needs its address in `site` in the config for that.

## Search for other programs

AI agents have their own ways in: an [MCP server](./ai.md#let-an-assistant-search-your-docs), and at Cloudflare [a search that answers in Markdown](./cloudflare.md#search-for-agents).
