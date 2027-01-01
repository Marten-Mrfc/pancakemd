---
title: Changelog
description: Releases with their dates and tags, which readers can filter and follow by RSS.
seoTitle: "Changelog page from a CHANGELOG.md | PancakeMD"
seoDescription: "Turn a CHANGELOG.md in the Keep a Changelog format into a release history with dates, filters, links to each version and an RSS feed."
keywords: [release notes, versions, keep a changelog, history, rss, feed, what is new]
---

::::demo
:::update[2.4.0]{date=2026-12-18 tags="feature, fix"}
- Reports can be exported to CSV.
- Search no longer skips the last page.
:::

:::update[2.3.0]{date=2026-11-02 tags="breaking"}
`settings.yml` is now `settings.toml`.
:::
::::

Put the newest version at the top. When the page has two tags or more, readers get a filter above the first version. Every version has its own address, such as `#2-4-0`.

Write what changes for the person who reads it. "Reports can be exported to CSV" says more than "Add CSV serializer".

| Your case | Use |
|---|---|
| You have a `CHANGELOG.md` | [That file](#use-your-changelogmd), without writing anything twice |
| News with a story and a picture | [Blog](../guide/blog.md) |
| One option that came with a version | [`:since`](#mark-what-is-new-elsewhere) |

## Use your CHANGELOG.md

`npx pancakemd add changelog` makes the page. Is there a `CHANGELOG.md` in your project? Then the page shows that file.

A file with the name `CHANGELOG.md` that follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) looks like this list without any change. Put it in your content folder as `changelog.md`, or leave it where it is and bring it into a page:

```md
---
title: Releases
---

::include{file="../CHANGELOG.md"}
```

```md
## [Unreleased]

## [2.4.0] - 2026-12-18

### Added

- Reports can be exported to CSV.

[unreleased]: https://github.com/acme/app/compare/v2.4.0...HEAD
[2.4.0]: https://github.com/acme/app/compare/v2.3.0...v2.4.0
```

- Every `## [version] - date` becomes a version with its own address, such as `#2-4-0`.
- `### Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` and `Security` become tags that readers filter on. `[YANKED]` after the date does too.
- The links at the bottom give each version a **View changes** link.
- An empty Unreleased section is left out. It stays out of the feed, because it has no date.

The headings that release-please, conventional-changelog and Changesets write are read the same way. The Markdown copy of the page keeps your file as it is. `changelog: false` in the frontmatter of the file shows it as ordinary headings.

## Let readers follow it

With [`site`](../reference/01-config.md#site) set, a page with dated versions gets an RSS feed at its address plus `feed.xml`, such as `/changelog/feed.xml`, and the same as Atom (`atom.xml`) and JSON Feed (`feed.json`). Readers find it in the menu next to **Copy page**, and feed readers find it by themselves.

A folder gets one too when its pages have a `date` in their frontmatter and it has an `index.md`, for example for a [blog](../guide/blog.md). `feed: false` in the frontmatter of the changelog or the index turns it off.

## Options

| Option | What it does |
|---|---|
| `date` | Written as `2026-12-18`, shown in the language of the site |
| `tags` | Names with commas between them. Only `breaking`, `removed`, `security` and `deprecated` have a colour |
| `id` | Another address than the title |

## Mark what is new elsewhere

`:since[2.4]` says from which version something exists: :since[2.4]

## Change its looks

The looks are in `Update.css`. `npx pancakemd eject Update` starts a stylesheet of your own.
