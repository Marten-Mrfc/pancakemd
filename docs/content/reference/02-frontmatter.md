---
title: Frontmatter
description: Options at the top of a page.
seoTitle: "All frontmatter options | PancakeMD"
seoDescription: "Every option you can put in the frontmatter of a Markdown page: title, order, search, pictures for shared links and more."
keywords: [metadata, YAML, page options]
---

```md
---
title: Install
description: Get the program on your computer.
badge: new
---
```

| Field | Default | What it does |
|---|---|---|
| `title` | first heading, or the file name | Title of the page |
| `description` | none | Shown under the title, in search engines and in `llms.txt` |
| `sidebarLabel` | the title | Shorter name in the sidebar |
| `badge` | none | Small label in the sidebar, such as `new` |
| `order` | none | Place in the sidebar, or in the header for the `index.md` of a section. A number in the file name comes first |
| `icon` | none | Icon in the sidebar, a name from [Lucide](https://lucide.dev/icons) |
| `collapsed` | `false` | In the `index.md` of a group: `true` starts the group closed |
| `sidebar` | `true` | `false` leaves the page out of the sidebar |
| `search` | `true` | `false` leaves the page out of search |
| `keywords` | none | More words that find the page, as text or a list |
| `boost` | `1` | Higher moves the page up in search, lower moves it down |
| `llms` | `true` | `false` leaves the page out of the Markdown copies |
| `sitemap` | `true` | `false` leaves the page out of `sitemap.xml` |
| `layout` | `docs` | `wide` has no table of contents, `centered` no sidebar, `minimal` neither. `home` makes a [landing page](../guide/10-landing-page.md) |
| `toc` | `true` | `false` leaves out the table of contents |
| `autoTerms` | `true` | `false` marks no [glossary terms](../components/glossary.md) by itself on this page |
| `aiDisclosure` | none | Says how AI was used, with a short explanation: `human`, `human-checked`, `human-assisted`, `ai-drafted-rewritten`, `ai-drafted-reviewed` or `ai-generated` |
| `date` | none | Day of publication, as `2026-12-18`. Makes the page a [post](../guide/15-blog.md) and puts it in the [feed](../components/changelog.md#let-readers-follow-it) of its folder |
| `reviewed` | none | Day on which you last read the page and found it right, as `2026-12-31`. For [`check --outdated`](./03-commands.md#what-fell-behind) |
| `authors` | none | Who wrote the page, as names or as keys of `content/data/authors.yml`. `author` works too |
| `tags` | none | Subjects of a post, as a list or with commas between them |
| `feed` | `true` | `false` leaves out the feeds of a changelog or folder |
| `changelog` | `true` | `false` shows a `CHANGELOG.md` as ordinary headings, not as a [list of releases](../components/changelog.md#use-your-changelogmd) |
| `unlisted` | `false` | Publishes the page at its address, and leaves it out of the sidebar, lists, search, sitemap, `llms.txt` and search engines |
| `postsPerPage` | `10` | On the index page of a [blog](../guide/15-blog.md#long-blogs): posts on one page of the list. `false` puts all on one |
| `feedback` | `true` | `false` leaves out "Was this page helpful?", on a site that [asks it](../guide/20-print-offline.md#reader-feedback) |
| `draft` | `false` | `true` keeps the page out of the published site |

## Search engines and sharing

| Field | Default | What it does |
|---|---|---|
| `seoTitle` | the title and the site name | Title in search results and the browser tab |
| `seoDescription` | `description`, or the first paragraph | Text under the title in search results |
| `image` | drawn by the build | Picture for shared links, as a path or an address |
| `canonical` | the page itself | Page that this one is a copy of |
| `noindex` | `false` | `true` asks search engines to leave the page out, and removes it from `sitemap.xml` |
| `redirectFrom` | none | Old addresses of this page, as text or a list |
| `head` | none | More tags for this page, like `head` in the [config](./01-config.md#publishing) |
