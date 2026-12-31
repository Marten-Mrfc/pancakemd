---
title: Print, offline and feedback
description: Let readers save the docs as a PDF, read them without a connection and say what is missing.
seoTitle: "Docs as a PDF, offline and feedback | PancakeMD"
seoDescription: "Let readers save the whole documentation as a PDF, read it without a connection and tell you whether a page helped."
keywords: [pdf, print, pwa, offline, feedback, helpful, comments, giscus, discussion]
---

## Print or save as PDF

With `printPage: true` in the config, the build also writes `/print/`, a page that holds all other pages in the order of the sidebar. Open it from the menu next to **Copy page** and print it, or pick "Save as PDF" as the printer. Links from one page to another still work in the PDF. 1,000 pages add about a second to the build.

## Read offline

With `offline: true`, a reader's browser downloads the whole site on the first visit and shows that copy when there is no connection. Online, it always asks for the current page first. After a new build it only downloads the files that changed.

A site of 1,000 pages is a download of about 8 MB, and takes 45 MB on the reader's device. Videos and the print page are left out.

## Reader feedback

"Was this page helpful?" appears at the end of every page once the config says where the answers should go:

```ts title="pancakemd.config.ts"
export default defineConfig({
	feedback: "https://example.com/feedback",
});
```

Answers arrive as an ordinary form `POST`, so a form service or a small function at your host can receive them. At Cloudflare, PancakeMD can [keep them for you](./22-cloudflare.md#stored-feedback).

| Field | What it holds |
|---|---|
| `page` | Address of the page, such as `/guide/start/` |
| `helpful` | `yes` or `no` |
| `message` | What the reader added after the answer. It arrives as a second form, with the same `page` and `helpful` |

Nothing else is sent. In `pancakemd dev` you see the question, but answers go nowhere. `feedback: false` in the frontmatter of a page removes it there.

## Comments below a page

[giscus](https://giscus.app) shows a discussion on GitHub below a page, and readers with a GitHub account can answer there. It is free and has no trackers. You need a public repository with Discussions turned on and the giscus app installed.

Fill in your repository on [giscus.app](https://giscus.app). It gives you the four values for this script:

```ts title="components/comments.client.ts"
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

This puts it below the posts of a [blog](./15-blog.md). Leave out the condition to have it below every page:

```tsx title="components/PageMeta.after.tsx"
import type { LayoutProps } from "pancakemd";

export default function Comments({ page }: LayoutProps) {
	return page.frontmatter.date ? <div class="comments" /> : null;
}
```

The comments load when a reader gets near them, from giscus.app and GitHub. If your site has a privacy statement, name them there.
