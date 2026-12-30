---
title: Blog
description: Publish dated posts, with a list, authors, tags and a feed.
seoTitle: "Add a blog to your documentation | PancakeMD"
seoDescription: "Publish dated posts next to your documentation, in Markdown, with authors, tags, an archive and an RSS feed."
---

A page with a `date` is a post, as in [this example](https://pancakemd.com/demo/library/blog/):

![A list of posts with their authors, dates and tags](../images/feature-blog.png){frame dark=../images/feature-blog-dark.png}

Put posts in a folder, with an `index.md` that lists them:

:::files
- content
  - blog
    - index.md
    - sunset.md
    - first-release.md
:::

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

The newest post comes first, in the list and in the sidebar, where posts stand under their year once there is more than one year. Each post shows how long it takes to read, and links to the newer and the older one.

A file or folder that starts with a date, such as `2026-12-18-sunset.md`, needs no `date`. The date stays part of its address.

With two tags or more, readers get a filter, and `/blog/?tag=release` opens the list with that tag.

## What the list shows of a post

The list shows the `description` of a post, or else its first lines. To choose the part yourself, put `<!-- truncate -->` after it. In `.mdx` files `{/* truncate */}` works too.

```md title="content/blog/sunset.md"
---
title: Lamps that follow the sunset
date: 2026-12-18
---

Schedules now know when it gets dark where you live.

<!-- truncate -->

Set your location once.
```

## Long blogs

A page of the list holds 10 posts. Older ones are on `/blog/page/2/` and further, and the tags above the list then lead to the page of the tag. Change the number on the index page:

```md title="content/blog/index.md"
---
title: Blog
postsPerPage: 20
---

::posts
```

`postsPerPage: false` keeps every post on one page.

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

Then write `authors: ada`. The picture is an address on your site, here of `content/images/ada.jpg`. `github`, `x`, `linkedin` and `bluesky` take a name; any other site takes a full address.

## Tags

A tag needs no setup. To give one another label or a line about it, list it in `content/data/tags.yml`:

```yaml title="content/data/tags.yml"
release:
  label: Releases
  description: What is new in each version.
```

## Pages the blog gets by itself

| Address | What is on it |
|---|---|
| `/blog/archive/` | Every post by year |
| `/blog/tags/` | All tags, with the number of posts |
| `/blog/tags/release/` | The posts with one tag |
| `/blog/authors/` | All authors |
| `/blog/authors/ada/` | The posts of one author |

This starts when the `index.md` of the folder has `::posts` without options. The list links to the first three, and the tags and names on posts link to their pages.

To write such a page yourself, add the file, for example `content/blog/tags/release.md`:

```md title="content/blog/tags/release.md"
---
title: Releases
sidebar: false
---

What is new in each version.

::posts{from="/blog" tag=release}
```

These pages are in the sitemap, but not in the sidebar or the search results.

## Feeds

With a [public address](./08-publishing.md#set-the-address), the folder gets a feed as RSS (`/blog/feed.xml`), Atom (`/blog/atom.xml`) and [JSON Feed](https://www.jsonfeed.org/) (`/blog/feed.json`), with the whole text of the 50 newest posts.

## Show the newest posts elsewhere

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

## A post that is not ready, or not listed

`draft: true` shows a post while you write, in `pancakemd dev`, and keeps it out of the published site. `unlisted: true` publishes it at its address, and leaves it out of the lists, the sidebar, the search, the feeds and search engines. A post with a date in the future is published at once.
