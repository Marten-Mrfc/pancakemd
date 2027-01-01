---
title: Visitor counts
description: See what people read and search for, without cookies and without a slower site.
seoTitle: "Plausible, Umami or PostHog for your docs | PancakeMD"
seoDescription: "Count visits to your documentation with Plausible, Umami or PostHog, without cookies and without loading their script."
keywords: [analytics, statistics, visitors, tracking, plausible, umami, posthog, google analytics, privacy, cookies]
searches: [analytics, visitor counts, posthog, plausible]
---

```sh
npx pancakemd add plausible
```

The command asks for the name of your site there, and writes this in your config:

```ts title="pancakemd.config.ts"
export default defineConfig({
	analytics: { service: "plausible", id: "docs.example.com" },
});
```

## Choose a service

| Service | Choose it when | `id` is |
|---|---|---|
| [Plausible](https://plausible.io) | You want one page with the numbers that matter | The domain, as Plausible has it |
| [Umami](https://umami.is) | You want it on your own server, for free | The website ID, under **Settings**, **Websites** |
| [PostHog](https://posthog.com) | Your product uses it already | The project token, which starts with `phc_` |

`server` is the address of your own server. For PostHog in Europe it is `https://eu.i.posthog.com`, and `npx pancakemd add posthog` asks you that.

In PostHog, also turn on **Cookieless tracking** under **Settings**, **Project**, **Web analytics**. Without it, PostHog drops the visits.

## What is counted

| What happens | Name in your service |
|---|---|
| Somebody opens a page | A page view |
| A search finds nothing | `Search without result`, with the words |
| Somebody answers "Was this page helpful?" | `Feedback`, with yes or no |
| An address does not exist | `Page not found`, with the address |

The last three tell you what to write next. In Plausible, add them as goals with exactly these names.

In `pancakemd dev` nothing is sent, so you do not count yourself.

## Why it does not slow your site down

Nothing of the service is loaded. PostHog's own script is 120 kB, more than ten times all scripts of a normal page here. PancakeMD sends the same message itself with a script of about 1 kB, and only sites with this option have it.

It also keeps the [quick steps between pages](./scripts.md#scripts-for-the-whole-site). A script from another address would turn those off.

## Privacy

There are no cookies, and nothing is kept in the browser. The service does get the address of the page and the words of a search without a result, and as with every request the IP address of the reader. Name the service in your privacy statement. Whether you have to ask first depends on your law.

## Another service

Any service with a `<script>` tag works as [a tag in the head](./scripts.md#a-tag-from-a-service). Google Analytics is not an option here on purpose. Its script is 158 kB, and in Europe you need permission for its cookies.

Your own script can hear about searches and feedback too:

```ts title="components/count.client.ts"
import { behavior } from "pancakemd/client";

export default behavior("html", (_, { signal }) => {
	document.addEventListener(
		"pancakemd:event",
		(event) => console.log((event as CustomEvent).detail),
		{ signal },
	);
});
```

`detail` is `{ name: "search", data: { query, found } }` for each search while somebody types, or `{ name: "feedback", data: { helpful } }`.
