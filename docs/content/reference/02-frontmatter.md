---
title: Frontmatter
description: Everything you can write between the dashes at the top of a page.
seoTitle: "All frontmatter options | PancakeMD"
seoDescription: "Every option you can put in the frontmatter of a Markdown page: title, order, search, pictures for shared links and more."
keywords: [metadata, YAML, page options, front matter, settings of a page]
---

Frontmatter is a block with settings at the top of a file. Most pages need two:

```md title="content/guide/install.md"
---
title: Install
description: Get the program on your computer.
---
```

A name that does not exist gives a warning with the closest one. For a field of your own, which your components can read, use [`fields`](./01-config.md#files) in the config.

## Title and text

:::fields
- `title` string, default `the first heading, or the file name`: Title of the page.
- `description` string: Shown under the title, in search engines, in lists of pages and in `llms.txt`.
- `badge` string: A small label in the sidebar, such as `new`.
- `icon` string: Icon in the sidebar, with a name from [Lucide](https://lucide.dev/icons).
- `aiDisclosure` string: Says how AI was used, with a short explanation for readers. One of `human`, `human-checked`, `human-assisted`, `ai-drafted-rewritten`, `ai-drafted-reviewed` and `ai-generated`.
:::

## Place in the site

:::fields
- `sidebarLabel` string, default `the title`: A shorter name for the sidebar.
- `order` number: Place in the sidebar, or in the header for the `index.md` of a section. A number in the file name comes first. See [Navigation](../guide/navigation.md).
- `collapsed` boolean, default `false`: In the `index.md` of a group, `true` starts the group closed.
- `sidebar` boolean, default `true`: `false` leaves the page out of the sidebar.
- `redirectFrom` string or list: Old addresses of this page. They lead here, see [when a page moves](../guide/being-found.md#when-a-page-moves).
:::

## Layout

:::fields
- `layout` string, default `docs`: `wide` has no table of contents, `centered` no sidebar, and `minimal` neither. `home` makes a [landing page](../guide/landing-page.md).
- `toc` boolean, default `true`: `false` leaves out the table of contents.
- `autoTerms` boolean, default `true`: `false` marks no [glossary terms](../components/glossary.md) by itself on this page.
- `comments` boolean: `true` shows [comments](../guide/feedback.md#comments-below-a-page) below the page, and `false` leaves them out below a post.
- `feedback` boolean, default `true`: `false` leaves out "Was this page helpful?", on a site that [asks it](../guide/feedback.md).
:::

## Who can find it

:::fields
- `draft` boolean, default `false`: `true` keeps the page out of the published site. `pancakemd dev` shows it.
- `unlisted` boolean, default `false`: `true` publishes the page at its address, and leaves it out of the sidebar, lists, search, sitemap, `llms.txt` and search engines.
- `search` boolean, default `true`: `false` leaves the page out of the search of the site.
- `keywords` string or list: More words that find the page in the search of the site.
- `searches` string or list: What readers type to get here. [`check --search`](../guide/search.md#see-what-readers-find) tells you when this page is not among the first three results.
- `boost` number, default `1`: Higher moves the page up in search, and lower moves it down.
- `llms` boolean, default `true`: `false` leaves the page out of the [Markdown copies](../guide/ai.md#every-page-as-markdown).
:::

None of these keep a page secret. That takes [a login](../guide/private-site.md).

## Search engines and sharing

:::fields
- `seoTitle` string, default `the title and the name of the site`: Title in search results and in the tab of the browser.
- `seoDescription` string, default `the description, or the first paragraph`: Text under the title in search results.
- `image` string, default `drawn by the build`: Picture for shared links, as a path or an address.
- `noindex` boolean, default `false`: `true` asks search engines to leave the page out, and removes it from `sitemap.xml`.
- `sitemap` boolean, default `true`: `false` leaves the page out of `sitemap.xml`.
- `canonical` string, default `the page itself`: The page that this one is a copy of.
- `head` list: More tags for this page, like `head` in the [config](./01-config.md#publishing).
:::

## Blog and changelog

:::fields
- `date` date: Day of publication, as `2026-12-18`. It makes the page a [post](../guide/blog.md), and puts it in the [feed](../components/changelog.md#let-readers-follow-it) of its folder.
- `authors` string or list: Who wrote the page, as names or as keys of `content/data/authors.yml`. `author` works too.
- `tags` string or list: Subjects of a post.
- `feed` boolean, default `true`: `false` leaves out the feeds of a changelog or folder.
- `postsPerPage` number, default `10`: On the index page of a [blog](../guide/blog.md#when-the-blog-grows), how many posts stand on one page of the list. `false` puts all on one.
- `changelog` boolean, default `true`: `false` shows a `CHANGELOG.md` as ordinary headings, and not as a [list of releases](../components/changelog.md#use-your-changelogmd).
:::

## Keeping it right

:::fields
- `reviewed` date: Day on which you last read the page and found it right, as `2026-12-31`. [`check --outdated`](./03-commands.md#what-fell-behind) then counts the page as edited on that day.
:::
