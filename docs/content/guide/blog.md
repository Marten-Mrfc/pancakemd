---
title: Blog
description: Publish dated posts, with a list, authors, tags and a feed.
seoTitle: "Add a blog to your documentation | PancakeMD"
seoDescription: "Publish dated posts next to your documentation, in Markdown, with authors, tags, an archive and an RSS feed."
keywords: [add a blog, news, posts, rss, atom, feed, authors, tags, archive, release notes]
searches: [rss, blog]
---

```sh
npx pancakemd add blog
```

This makes a folder with two files, the list and the first post. A page with a `date` is a post:

```md title="content/blog/index.md"
---
title: Blog
---

::posts
```

```md title="content/blog/sunset.md"
---
title: Lamps that follow the sunset
description: Schedules now know when it gets dark where you live.
date: 2026-12-18
authors: [ada, noor]
tags: [release, schedules]
image: ./sunset.png
---

Set your location once.
```

`::posts` becomes the list, with the newest post first:

[![A list of posts with their authors, dates and tags](../images/feature-blog.png){frame dark=../images/feature-blog-dark.png}](https://pancakemd.com/demo/library/blog/)

In the sidebar, posts stand under their year once there is more than one year. Each post says how long it takes to read, and links to the newer and the older one.

:::tip[The date in the file name]
`2026-12-18-sunset.md` needs no `date` field. The date stays part of its address.
:::

## Choose what the list shows

The list shows the `description` of a post, or else its first lines. To choose the part yourself, put `<!-- truncate -->` after it. In `.mdx` files `{/* truncate */}` works too.

## Authors

A name is enough: `authors: Ada Lovelace`. To add a picture, a title and links, describe your authors once:

```yaml title="content/data/authors.yml"
ada:
  name: Ada Lovelace
  title: Maintainer
  url: https://example.com/ada
  image: /images/ada.jpg
  socials:
    github: ada
    linkedin: ada-lovelace
    mastodon: https://example.social/@ada
```

Then write `authors: ada`. The picture is an address on your site, here of `content/images/ada.jpg`. `github`, `x`, `linkedin` and `bluesky` take a name, and any other site a full address.

## Tags

A tag needs no setup. With two or more, readers get a filter above the list, and `/blog/?tag=release` opens it with that tag. To give a tag another label or a line about it:

```yaml title="content/data/tags.yml"
release:
  label: Releases
  description: What is new in each version.
```

## Drafts, and posts without a listing

| Field | In `pancakemd dev` | On the published site |
|---|---|---|
| `draft: true` | Shown | Left out |
| `unlisted: true` | Shown | Only at its own address, not in lists, search, feeds or search engines |

A post with a date in the future is published at once, so use `draft` to wait.

## The newest posts on another page

```md title="content/index.md"
::posts{from="/blog" limit=3}
```

| Option | What it does |
|---|---|
| `from` | Folder with the posts. Without it, the folder of the page |
| `limit` | Largest number of posts |
| `tag` | Only posts with this tag |
| `author` | Only posts by this author: the name, or the key in `authors.yml` |

A list with `limit`, `tag` or `author` has no filter.

## Feeds

With a [public address](./publishing.md#set-the-address), the folder gets a feed as RSS (`/blog/feed.xml`), Atom (`/blog/atom.xml`) and [JSON Feed](https://www.jsonfeed.org/) (`/blog/feed.json`). They hold the whole text of the 50 newest posts.

## When the blog grows

A page of the list holds 10 posts. Older ones are on `/blog/page/2/` and further. `postsPerPage: 20` on the index page changes the number, and `postsPerPage: false` keeps every post on one page.

These pages make themselves, when the `index.md` has `::posts` without options:

| Address | What is on it |
|---|---|
| `/blog/archive/` | Every post by year |
| `/blog/tags/` | All tags, with the number of posts |
| `/blog/tags/release/` | The posts with one tag |
| `/blog/authors/` | All authors |
| `/blog/authors/ada/` | The posts of one author |

They are in the sitemap, but not in the sidebar or the search. To write one yourself, add the file:

```md title="content/blog/tags/release.md"
---
title: Releases
sidebar: false
---

What is new in each version.

::posts{from="/blog" tag=release}
```

Only release notes? A [changelog](../components/changelog.md) is one page, and has a feed too.
