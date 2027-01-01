---
title: Standards
description: Which open standards and guidelines PancakeMD follows fully, partly or not at all.
seoTitle: "Web and Markdown standards it follows | PancakeMD"
seoDescription: "Which standards PancakeMD follows fully, partly or not at all: CommonMark, GFM, WCAG 2.2, sitemaps, robots.txt, llms.txt, feeds and more."
keywords: [commonmark, gfm, keep a changelog, semver, security.txt, conformance, html validation]
---

**Yes** means PancakeMD follows it, **partly** means that the difference is named here, and **no** means that it does not.

## Writing

| Standard | Follows it | What that means |
|---|---|---|
| [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/) | Partly | 626 of the 652 examples come out as the specification says. A test keeps it that way |
| [GitHub Flavored Markdown](https://github.github.com/gfm/) | Partly | Tables, task lists, strikethrough, footnotes, alerts and bare links work. See below for the rest |
| [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) | Yes | A `CHANGELOG.md` becomes a [list of releases](../components/changelog.md#use-your-changelogmd) |
| [YAML frontmatter](https://yaml.org/spec/1.2.2/) | Yes | With checks for [known fields](./02-frontmatter.md) |
| [Diátaxis](https://diataxis.fr) | Partly | PancakeMD does not make you sort pages, and has [a template for each kind](../guide/good-docs.md#templates). These docs keep the kinds apart by page, and group them by subject |

Where CommonMark and PancakeMD differ:

- Markdown is read inside HTML elements, so you can write it in a `<div>`
- HTML comments are left out of the page
- HTML elements that stay open are closed, and a closing tag too many is left out, so broken HTML cannot break the page around it
- A tag that starts with a capital letter is a component
- Bare web and email addresses become links, as on GitHub
- Escapes such as `\+` are not read in the language name of a code block, and a backtick inside an HTML attribute can be read as code

GitHub also differs in three ways: it links `name@1.2.0` as an email address where PancakeMD leaves it as text, it links `ftp://` addresses, and it escapes tags such as `<title>` that PancakeMD passes on.

## The published site

| Standard | Follows it | What that means |
|---|---|---|
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/), A and AA | Partly | PancakeMD's own parts are made to meet it. Your texts and pictures are yours to check, see [accessibility](../guide/accessibility.md) |
| [HTML](https://html.spec.whatwg.org/) | Partly | See below |
| [Sitemaps 0.9](https://www.sitemaps.org/protocol.html) | Yes | One file, so for at most 50,000 pages |
| [OpenSearch 1.1](https://github.com/dewitt/opensearch) | Partly | The description, so that browsers can search the site from their address bar. No results as a feed |
| [robots.txt, RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) | Yes | With the `aiCrawlers` option. Adds [Content Signals](https://contentsignals.org) and the draft for [AI preferences](https://datatracker.ietf.org/wg/aipref/about/) when you refuse something |
| [TDM Reservation Protocol](https://www.w3.org/community/reports/tdmrep/CG-FINAL-tdmrep-20240510/) | Partly | A mark on every page when `aiCrawlers` refuses training. No policy file |
| [WebMCP](https://webmachinelearning.github.io/webmcp/) | Yes | The version in Chrome 149 to 165, and the draft of December 2026. Tried in Chrome 159 |
| Agentic Resource Discovery, a draft | Partly | `ard.json` with one skill, and the MCP server of a site at Cloudflare |
| [Agent Skills](https://agentskills.io) discovery 0.2.0 | Yes | `/.well-known/agent-skills/index.json`, for a site at the root of a domain |
| [HTTP QUERY, RFC 10008](https://www.rfc-editor.org/rfc/rfc10008) | Partly | For the [search for agents](../guide/cloudflare.md#search-for-agents) at Cloudflare |
| [IndexNow](https://www.indexnow.org/documentation) | Yes | With the `indexNow` option and `pancakemd indexnow` |
| [RSS 2.0](https://www.rssboard.org/rss-specification), [Atom, RFC 4287](https://www.rfc-editor.org/rfc/rfc4287) and [JSON Feed 1.1](https://www.jsonfeed.org/version/1.1/) | Yes | For changelogs and dated folders |
| [schema.org](https://schema.org) | Yes | `TechArticle`, `BlogPosting` with authors, `BreadcrumbList` and `WebSite` |
| [Open Graph](https://ogp.me) | Yes | With a drawn picture for shared links |
| [llms.txt](https://llmstxt.org) | Yes | And a Markdown copy of every page |
| [security.txt, RFC 9116](https://www.rfc-editor.org/rfc/rfc9116) | Partly | Put yours in `content/public/.well-known/`. PancakeMD does not write or check it |
| [Language tags, BCP 47](https://www.rfc-editor.org/info/bcp47) and right-to-left text | Partly | The language and direction are set on every page. No right-to-left site has been checked by a reader of that language |
| [Content Security Policy](https://www.w3.org/TR/CSP3/) | No | Pages have small scripts and styles of their own, and no policy is written |
| [Web app manifest](https://www.w3.org/TR/appmanifest/) | No | |

The [W3C validator](https://validator.github.io/validator/) still reports a few things in PancakeMD's pages:

- the folding lines in code and logs are `<details>` inside `<code>`
- formulas have a `scriptlevel` attribute
- one checkbox has `autocomplete`
- a block component inside a sentence or a quiz answer ends up where only text belongs

It also does not know some newer CSS that PancakeMD uses.

## Tools and files it reads

| Standard | Follows it | What that means |
|---|---|---|
| [OpenAPI](https://www.openapis.org) 3.0, 3.1, 3.2 and Swagger 2 | Yes | See [API pages](../guide/api.md) |
| [Model Context Protocol](https://modelcontextprotocol.io) | Yes | `pancakemd mcp`, and `/mcp` [at Cloudflare](../guide/cloudflare.md#mcp-server) with a server card. Revisions up to 2026-07-28 |
| [Command Line Interface Guidelines](https://clig.dev) | Partly | Help, `--version`, suggestions for typos, exit codes, errors on stderr and `NO_COLOR` work. Only `check` has `--json` |

## PancakeMD's own repository

| Standard | Follows it | What that means |
|---|---|---|
| [Semantic Versioning 2.0.0](https://semver.org) | Yes | Before 1.0 a minor version can break things |
| [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) | Yes | [The changelog](./06-changelog.md) is that file |
| [Community files](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions) | Partly | README, licence, contributing, security policy and templates. No code of conduct yet |
| [EditorConfig](https://editorconfig.org) | Yes | |
| [Conventional Commits](https://www.conventionalcommits.org) | No | |
