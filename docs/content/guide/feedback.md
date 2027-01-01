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

One "no" says little. Look for the page with the most of them, and read the messages with it. Most of the time a step is missing, or the page is about something else than its title says. Do the same with [searches without a result](./search.md#hear-what-was-not-found): those are pages that you have not written yet. A [visitor counter](./analytics.md) keeps those for you.

## Comments below a page

```sh
npx pancakemd add comments
```

Your posts now have a discussion on GitHub below them, through [giscus](https://giscus.app). Readers with a GitHub account can answer there. It is free and has no trackers.

Your repository has to be public, with these two turned on:

1. **Discussions**, in the settings of the repository.
2. The [giscus app](https://github.com/apps/giscus), for that repository.

The command asks giscus for the codes of your repository and writes them in the config:

```ts title="pancakemd.config.ts"
export default defineConfig({
	comments: {
		repo: "acme/lantern",
		repoId: "R_…",
		category: "Announcements",
		categoryId: "DIC_…",
	},
});
```

Every page with a `date` has comments then. `comments: true` in the frontmatter of another page adds them there, and `comments: false` leaves them out below a post. For all pages, write `everywhere: true` in the config.

The discussion loads when a reader gets near it, so a page opens as fast as before. It comes from giscus.app and GitHub. If your site has a privacy statement, name them there.
