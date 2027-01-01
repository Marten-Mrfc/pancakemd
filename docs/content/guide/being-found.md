---
title: Be found and shared
sidebarLabel: Being found
description: Titles for search engines, pictures for shared links, and old addresses that keep working.
seoTitle: "SEO for documentation sites | PancakeMD"
seoDescription: "Help Google and Bing find your documentation: titles, descriptions, a sitemap, IndexNow, pictures for shared links and redirects for moved pages."
keywords: [seo, google, bing, sitemap, search console, indexnow, open graph, social card, favicon, redirect, canonical]
searches: [favicon, redirect, sitemap]
---

Set the public address, and most of this happens by itself:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
});
```

The build then writes `sitemap.xml`, tells search engines which address of a page counts, describes each page in the form they ask for, and draws a picture for shared links.

## Tell Google and Bing that you exist

Once, after the first publish:

<Steps checkable>

1. Add your site in [Google Search Console](https://search.google.com/search-console), and give it the address of your `sitemap.xml`.
2. Do the same in [Bing Webmaster Tools](https://www.bing.com/webmasters). It can take your site over from Google. Other search engines and assistants use what Bing knows.

</Steps>

A file that proves the site is yours goes in `content/public/`.

## Write for the results page

People decide from two lines whether to open your page. `title` and `description` become those lines. When the short title of your page says too little there, give the results one of their own:

```yaml
---
title: Publishing
description: Build the site and put it online.
seoTitle: Host docs on GitHub Pages or Netlify
seoDescription: Put a documentation site online, with a workflow you can copy.
---
```

Put the words in it that somebody would type. Keep the title below 60 signs and the description below 160, because the rest is cut off.

## Say what changed

Search engines find a new page by themselves, after hours or weeks. Bing, Yandex, Naver and Seznam also take a message, through [IndexNow](https://www.indexnow.org). Set `indexNow: true`, publish once, and run this after every later publish:

```sh
npx pancakemd indexnow
```

It sends the pages that changed in the last week. [The command](../reference/03-commands.md#indexnow) has options for more. Google does not take part.

## Pictures for shared links

Chat apps and social media show a picture with a link. The build draws one with the name and description of your site. With one line, every page gets its own, with its title and section:

```ts title="pancakemd.config.ts"
export default defineConfig({
	socialImages: true,
});
```

The first build takes 1 to 3 seconds longer for every 1,000 pages, and later builds use the pictures again.

| To use your own | Do this |
|---|---|
| For the whole site | Put `social.png` in `content/public/`, and leave `socialImages` out |
| For one page | `image: ./picture.png` in its frontmatter |
| Another drawing | Your own [`SocialCard.tsx`](./components.md) |

## The icon in the tab

Put `icon.svg` or `icon.png` in `content/`. Without one, the logo is used, and otherwise the first letter of the name of your site.

## When a page moves

Links from other sites, bookmarks and search results go to the old address for years. Name it in the page that took its place:

```md
---
title: Install
redirectFrom: /docs/setup/
---
```

That is enough for your own pages. [`pancakemd move`](./navigation.md#move-or-rename-a-page) writes it for you. Did all addresses change, because you came from another tool? [`check --old-site`](./moving.md#find-addresses-that-would-break) finds the ones that lead nowhere. When a page went to another site, use `redirects` in the [config](../reference/01-config.md#publishing).

## Stay out of search engines

`noindex: true` in the frontmatter does it for one page, and `searchEngines: false` in the config for the site. For AI there are [separate switches](./ai.md#who-may-read-your-site). Neither of them makes a site [private](./private-site.md).
