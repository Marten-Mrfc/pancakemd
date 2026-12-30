---
title: Search
description: What readers can type, and how to steer the results.
seoTitle: "Built-in search for documentation | PancakeMD"
seoDescription: "Full-text search that forgives typing mistakes and runs in the browser. There is no service to pay for, and nothing readers type is sent."
keywords: [command palette, synonyms, boost]
---

Search works without setup. The index is made of plain files in your site, so there is no service to run and nothing readers type leaves their browser.

::search-field[Try it: shedule, max_level or >]

Open it with :kbd[Mod+K] or :kbd[/]. Text you selected on the page is filled in. Readers who set off :kbd[/] by accident, for example with speech control, can turn it off with an action under `>`.

## What readers can type

![The search window. "shedule" shows results for "schedule", with a preview of the first page beside them](../images/feature-search.png){frame dark=../images/feature-search-dark.png}

| Typed | Finds |
|---|---|
| `lamps` | Pages with "lamp", "lamps" or a longer word that starts the same |
| `shedule` | "schedule", with a line that says so |
| `dimLamp`, `max_level`, `C#` | Names in code, whole or in part |
| `creche` | "crèche" |
| `port` | The option `port` in a `:::fields` list, with a link straight to it |
| `how do I dim a lamp?` | The pages that have most of it. Words such as "how" and "I" do not count |
| `>` | Actions, such as switching the theme or language, or copying the page as Markdown |
| `#` | Headings on the current page |

Plurals and verb endings are matched in English and Dutch. Chinese, Japanese and Thai text is found too.

When matches are spread over several top-level folders, buttons under the box limit the results to one of them.

## Move a page up or down

A title counts most, then headings, then text, then code. When that is not enough, say so in the page:

```yaml
---
title: Signing in
keywords: [login, password]
boost: 2
---
```

`search: false` leaves a page out. The `aliases` of a [glossary page](./02-writing.md) count as keywords.

## Words that mean the same

```ts
import { defineConfig } from "pancakemd";

export default defineConfig({
	search: {
		synonyms: [["login", "signin"], ["delete", "remove"]],
		report: "https://github.com/you/docs/issues/new?title=Search:%20{query}",
	},
});
```

With `report`, a search without results offers a link to tell you about it.

## Use your own search service

A site that already has hosted search can keep it behind the same box. Write `components/Search.client.ts`:

```ts
import { searchWith } from "pancakemd/theme/Search.client";

export default searchWith(async (text) => {
	const response = await fetch(`https://search.example.com/?q=${encodeURIComponent(text)}`);
	const { hits } = await response.json();
	return hits.map((hit) => ({ title: hit.title, url: hit.url, text: hit.summary }));
});
```

A page can also have a `trail`, such as `["Guide", "Setup"]`, and `sections` with a `heading`, `url` and `text` each. What readers type then goes to that service. Recent pages, actions and headings keep working as before.

## Add an action

Any element with `data-pc-action` on a page becomes an action under `>`. Choosing it clicks the element:

```html
<button data-pc-action="Start the tour">Tour</button>
```
