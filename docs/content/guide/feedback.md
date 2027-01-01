---
title: Feedback and comments
sidebarLabel: Feedback
description: Ask "Was this page helpful?", and let readers discuss a page.
seoTitle: "\"Was this page helpful?\" and comments for docs | PancakeMD"
seoDescription: "Ask readers of your documentation whether a page helped, keep the answers, and show a discussion on GitHub below a page with giscus."
keywords: [helpful, rating, comments, giscus, discussion, survey, form]
searches: [comments, was this page helpful]
---

"Was this page helpful?" appears below every page once the config says where the answers go:

```ts title="pancakemd.config.ts"
export default defineConfig({
	feedback: "https://example.com/feedback",
});
```

[See it on an example](https://pancakemd.com/demo/helpcenter/start/), at the end of the page.

## Where the answers can go

- **Cloudflare**: `cloudflare: { feedback: true }` keeps them in a [database of your own](./cloudflare.md#stored-feedback), and you write nothing.
- **A form service**: answers are an ordinary form `POST`, so give the address of the form.
- **A function at your host**: it receives these fields.

:::fields
- `page` string: Address of the page, such as `/guide/start/`.
- `helpful` string: `yes` or `no`.
- `message` string: What the reader added after the answer. It arrives as a second form, with the same `page` and `helpful`.
:::

Nothing else is sent. In `pancakemd dev` you see the question, but answers go nowhere. `feedback: false` in the frontmatter of a page leaves it out there.

## What to do with them

One "no" says little. Look for the page with the most of them, and read the messages with it. Most of the time a step is missing, or the page is about something else than its title says. Do the same with [searches without a result](./search.md#hear-what-was-not-found): those are pages that you have not written yet.

## Comments below a page

[giscus](https://giscus.app) shows a discussion on GitHub below a page. Readers with a GitHub account can answer there. It is free and has no trackers. You need a public repository with Discussions turned on and the giscus app installed.

<Steps>

1. Fill in your repository on [giscus.app](https://giscus.app). It gives you four values.
2. Put those in this script:

   ```ts title="components/comments.client.ts" {4-7}
   import { behavior } from "pancakemd/client";

   const SETTINGS = {
   	repo: "acme/lantern",
   	repoId: "R_…",
   	category: "Announcements",
   	categoryId: "DIC_…",
   	mapping: "pathname",
   };

   const theme = () => {
   	const chosen = document.documentElement.dataset.pcTheme;
   	return chosen ?? "preferred_color_scheme";
   };

   export default behavior(".comments", (element, { signal }) => {
   	const script = document.createElement("script");
   	script.src = "https://giscus.app/client.js";
   	script.crossOrigin = "anonymous";
   	Object.assign(script.dataset, SETTINGS, { theme: theme(), loading: "lazy" });
   	element.append(script);

   	const follow = new MutationObserver(() => {
   		const frame = element.querySelector("iframe");
   		frame?.contentWindow?.postMessage({ giscus: { setConfig: { theme: theme() } } }, "https://giscus.app");
   	});
   	follow.observe(document.documentElement, { attributeFilter: ["data-pc-theme"] });
   	signal.addEventListener("abort", () => follow.disconnect());
   });
   ```

3. Show it below the posts of a [blog](./blog.md). Leave out the condition to have it below every page:

   ```tsx title="components/PageMeta.after.tsx"
   import type { LayoutProps } from "pancakemd";

   export default function Comments({ page }: LayoutProps) {
   	return page.frontmatter.date ? <div class="comments" /> : null;
   }
   ```

</Steps>

The comments load when a reader gets near them, from giscus.app and GitHub. If your site has a privacy statement, name them there.
