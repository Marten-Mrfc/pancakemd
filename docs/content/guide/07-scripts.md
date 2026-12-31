---
title: Browser scripts
description: Add code that runs in the browser, for clicks and other input.
keywords: [JavaScript, TypeScript, interactive]
---

A component's HTML is made during the build. To let it do something in the browser, add a file that ends in `.client.ts`.

```ts title="components/Price.client.ts"
import { behavior } from "pancakemd/client";

export default behavior(".price", (element, { signal }) => {
	element.addEventListener("click", () => element.classList.toggle("yearly"), { signal });
});
```

The function runs once for every element that matches the selector, also for elements that appear after a live edit.

Pass `signal` to listeners and requests. It stops them when the element leaves the page, so nothing runs twice.

## Respect reduced motion

Some readers ask their system for less movement. Check it at the moment you start an animation:

```ts
export default behavior(".price", (element, { reducedMotion }) => {
	if (reducedMotion()) {
		return;
	}
	element.animate({ opacity: [0, 1] }, 200);
});
```

## Extend or remove a default script

This keeps the tabs of the theme and adds a line of your own:

```ts title="components/Tabs.client.ts"
import { behavior } from "pancakemd/client";
import base from "pancakemd/theme/Tabs.client";

export default behavior(base.selector, (element, context) => {
	element.addEventListener("click", () => console.log("tab clicked"), { signal: context.signal });
	return base.setup(element, context);
});
```

To turn a script off, export `null`:

```ts title="components/Tabs.client.ts"
export default null;
```

## Which pages load what

The scripts and styles of a theme component load only on pages that have it in their HTML. Your own files load on every page, so keep them small.

If your script adds a theme component to a page later, its styles may be missing there. Put the component in the page itself and show it when you need it.

For a script that belongs to the whole site, use a name in lower case, such as `components/analytics.client.ts`, and `"html"` as the selector.

## When the reader goes to another page

In Chrome, a link to another page of your site does not load a new document. The new page takes the place of the old one, and your behaviors stop and start with their elements. A script with `"html"` as the selector runs once. To hear of each next page, listen to this event:

```ts title="components/analytics.client.ts"
import { behavior } from "pancakemd/client";

export default behavior("html", (_, { signal }) => {
	const count = () => console.log("visit", location.pathname);
	count();
	document.addEventListener("pancakemd:update", count, { signal });
});
```

Pages load whole, as before, when they have a script from another address (except the visitor counter of Cloudflare), a script of yours in the head, or one that waits for the `load` event. To always load whole pages:

```ts title="components/pages.client.ts"
export default null;
```
