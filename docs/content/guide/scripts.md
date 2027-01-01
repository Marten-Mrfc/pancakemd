---
title: Browser scripts
description: Add code that runs in the browser of your reader, for clicks and other input.
seoTitle: "Add JavaScript to a docs site | PancakeMD"
seoDescription: "Add a small script to a component, change how a default one behaves, or load analytics, in a documentation site without a framework."
keywords: [JavaScript, TypeScript, interactive, analytics, google analytics, tracking code, behavior, client, event]
searches: [google analytics, tracking code]
---

A component becomes HTML during the build. To let it react to a reader, put a file with the same name beside it that ends in `.client.ts`:

```ts title="components/Price.client.ts"
import { behavior } from "pancakemd/client";

export default behavior(".price", (element, { signal }) => {
	element.addEventListener("click", () => element.classList.toggle("yearly"), { signal });
});
```

The function runs once for every element that matches `.price`, also for one that appears later. Pass `signal` to listeners and requests: it stops them when the element leaves the page, so nothing runs twice.

## Scripts for the whole site

For something that does not belong to a component, use a name in lower case, and `"html"` as the selector. This counts visits:

```ts title="components/analytics.client.ts"
import { behavior } from "pancakemd/client";

export default behavior("html", (_, { signal }) => {
	const count = () => console.log("visit", location.pathname);
	count();
	document.addEventListener("pancakemd:update", count, { signal });
});
```

In Chrome, a link to another page does not load a new document: the new page takes the place of the old one. So a script for `"html"` runs once, and `pancakemd:update` tells it about each next page. Scripts for other elements stop and start with them, so you do not have to do anything.

### A tag from a service

For Plausible, Umami and PostHog there is [an option](./analytics.md) that loads nothing of them. Visitor counters, chat buttons and the like give you a `<script>` tag to paste. Write it as an option instead:

```html
<script defer data-domain="docs.example.com" src="https://stats.example.com/script.js"></script>
```

```ts title="pancakemd.config.ts"
export default defineConfig({
	head: [
		{ script: { src: "https://stats.example.com/script.js", defer: true, "data-domain": "docs.example.com" } },
	],
});
```

It is then in the head of every page. With a script from another address, a link loads the next page as a whole, so a counter sees each visit without any work from you. Does your law ask for permission before you count? That is for you to arrange.

## Change a default script

This keeps the tabs of the theme and adds a line of your own:

```ts title="components/Tabs.client.ts"
import { behavior } from "pancakemd/client";
import base from "pancakemd/theme/Tabs.client";

export default behavior(base.selector, (element, context) => {
	element.addEventListener("click", () => console.log("tab clicked"), { signal: context.signal });
	return base.setup(element, context);
});
```

`npx pancakemd eject Tabs --script` writes such a file. To turn a script off, export nothing:

```ts title="components/Tabs.client.ts"
export default null;
```

## Ask before you move

Some readers ask their system for less movement. Look at that at the moment you start an animation:

```ts
export default behavior(".price", (element, { reducedMotion }) => {
	if (reducedMotion()) {
		return;
	}
	element.animate({ opacity: [0, 1] }, 200);
});
```

## Which pages load what

- The scripts and styles of a **theme component** load only on pages that have it.
- **Your own files** load on every page, so keep them small.

When your script adds a theme component to a page later, its styles may be missing there. Put the component in the page, and show it when you need it.

:::details[When a page loads as a whole after all]
This happens when a page has a script from another address (except the visitor counter of Cloudflare), a script of yours in the head, or one that waits for the `load` event. To always load whole pages:

```ts title="components/pages.client.ts"
export default null;
```
:::
