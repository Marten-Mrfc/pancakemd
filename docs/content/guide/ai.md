---
title: Docs for AI assistants
sidebarLabel: AI assistants
description: Let assistants read and search your docs, let them write pages, or keep them out.
seoTitle: "Docs for AI: llms.txt, MCP and Markdown | PancakeMD"
seoDescription: "Give ChatGPT, Claude and coding assistants your documentation as Markdown, llms.txt and an MCP server, or keep AI crawlers out."
keywords: [llms.txt, mcp, webmcp, chrome, gemini, chatgpt, claude, copilot, cursor, crawler, robots.txt, noindex, skill]
searches: [mcp, llms.txt]
---

Many readers ask an assistant before they open your site. An assistant answers better from text than from a page full of menus, so a build writes everything twice: once for people, and once as Markdown. You do not have to set anything.

| You want | Go to |
|---|---|
| To see what assistants get | [Every page as Markdown](#every-page-as-markdown) |
| A coding assistant that knows your docs | [Let an assistant search your docs](#let-an-assistant-search-your-docs) |
| A coding assistant that writes your docs | [An assistant that writes your docs](#an-assistant-that-writes-your-docs) |
| Answers on the site itself | [Questions to the AI in Chrome](#questions-to-the-ai-in-chrome) |
| AI to stay away | [Who may read your site](#who-may-read-your-site) |

## Every page as Markdown

| Address | What it is |
|---|---|
| `/guide/install.md` | The page `/guide/install/` as Markdown |
| `/llms.txt` | All pages, with a line about each. A large site has one list for each section |
| `/llms-full.txt` | The text of the whole site in one file |

Look at [the Markdown of this page](https://pancakemd.com/guide/ai.md), or the [`llms.txt` of this site](https://pancakemd.com/llms.txt).

What a page shows with its looks, the Markdown says in words:

| On the page | In the Markdown |
|---|---|
| Text for some readers | Starts with who it is for, such as **Only for os: windows** |
| A quiz | Says that the ticked answers are the right ones |
| `:since[2.4]` and `:requires[Java 21]` | (since 2.4) and Requires: Java 21 |
| A changelog entry | A heading with its date and tags |
| A post | Its date, authors and tags |
| `<Glossary />` | A list of the terms with what they mean |
| A page of an old or unreleased version | Says which version it is |

`llms.txt` also links to the lists of your other versions and languages.

## From a page to an assistant

![The menu beside Copy page, with the assistants and the page as Markdown](../images/feature-menu.png){frame dark=../images/feature-menu-dark.png}

**Copy page** below the title copies the Markdown. The menu beside it opens the page in ChatGPT, Claude or Perplexity, with a question ready to type. `assistants` in the [config](../reference/01-config.md#search-engines-and-ai) changes that list.

## Let an assistant search your docs

Assistants that support the Model Context Protocol (MCP) can search the published site while they work. Put your address in, and give readers the result to copy:

:::try[Your docs]
- `NAME`: What the assistant calls them, such as `lantern-docs`
- `ADDRESS`: The address of the site, such as `https://docs.example.com`
:::

```json title=".mcp.json"
{
	"mcpServers": {
		"NAME": { "command": "npx", "args": ["-y", "pancakemd", "mcp", "ADDRESS"] }
	}
}
```

Then ask the assistant something that only your docs know. [`pancakemd mcp`](../reference/03-commands.md#mcp) has the tools that it gets. A site at Cloudflare can have [the MCP server at its own address](./cloudflare.md#mcp-server), and then nobody installs anything.

## An assistant that writes your docs

Claude Code, Cursor, Codex and others know Markdown, and do not know the blocks of PancakeMD. This skill teaches them those, and to run `check` when they are done:

```sh
npx skills add Marten-Mrfc/pancakemd
```

Run it in the folder of your project. [`skills`](https://github.com/vercel-labs/skills) is a tool of Vercel that puts the file where your assistant looks for it. You can also [copy the file](https://github.com/Marten-Mrfc/pancakemd/blob/main/skills/pancakemd/SKILL.md) yourself, for Claude Code to `.claude/skills/pancakemd/SKILL.md`.

## Questions to the AI in Chrome

With `browserAi: true`, the menu beside **Copy page** gets two more items: **Key points of this page** and **Ask about these docs**. An answer comes from the pages that search finds, with links to them.

The model is part of Chrome and runs on the computer of the reader. You need no key and no server, and questions are not sent anywhere.

:::note[Not every reader sees it]
The items only show in Chrome on a computer with 22 GB of free disk space, when it has a model for the language of the page. The first time, Chrome has to download that model: about 4 GB, once for all websites. The window says so, and how to remove it again, before anything is downloaded.
:::

`browserAi: { summary: true }` or `{ ask: true }` gives one of the two.

## Agents in the browser

An AI agent in Chrome can use your docs through [WebMCP](https://developer.chrome.com/docs/ai/webmcp) instead of clicking around. Every page offers it four tools:

| Tool | What it does |
|---|---|
| `search_docs` | Searches the docs |
| `read_page` | Reads a page or one section as Markdown. Without a path, the page that is open |
| `list_pages` | Lists all pages |
| `open_page` | Shows another page to the reader |

WebMCP is still a trial in Chrome, so for now it only works on sites that sign up. Get a token for your address in [Chrome's origin trials](https://developer.chrome.com/origintrials/), and add it:

```ts title="pancakemd.config.ts"
export default defineConfig({
	webmcp: { originTrial: "your token" },
});
```

A browser without WebMCP loads nothing extra. `webmcp: false` turns the tools off.

To add a tool of your own, make `components/WebMcp.client.ts`:

```ts title="components/WebMcp.client.ts"
import { webTools } from "pancakemd/theme/WebMcp.client";

export default webTools([
	{
		name: "check_status",
		description: "Says whether the service works right now.",
		effect: "none",
		run: async () => (await fetch("https://status.example.com/now.txt")).text(),
	},
]);
```

`effect` is `"none"` for a tool that only reads, and `"consequential"` for one that cannot be undone. A tool with the name of a default one replaces it.

## Who may read your site

By default everyone may. Search engines and AI have separate switches in the config:

| You want | Set |
|---|---|
| AI may answer from the docs, but not train on them | `aiCrawlers: "no-training"` |
| No AI crawlers at all | `aiCrawlers: "refuse"` |
| Not in search engines | `searchEngines: false` |
| No Markdown copies and no `llms.txt` | `llms: false` |
| No tools for agents in the browser | `webmcp: false` |

An object decides per purpose, and per crawler by its name in `robots.txt`:

```ts title="pancakemd.config.ts"
export default defineConfig({
	aiCrawlers: {
		training: false,
		search: true,
		assistants: true,
		bots: { CCBot: true, PerplexityBot: false },
	},
});
```

For a single page, use `noindex: true` or `llms: false` in its [frontmatter](../reference/02-frontmatter.md#search-engines-and-sharing).

These are requests, and there are limits to them:

- A crawler can ignore them. Only a password or a firewall keeps everyone out.
- Crawlers read `robots.txt` only at the root of a domain. For a site in a folder, such as `example.com/docs/`, put the rules in the `robots.txt` of the domain. The build tells you when this is the case.
- Assistants that open a page because a person asks, such as Google's, often do not follow `robots.txt`.
- For the AI answers in Google Search, `robots.txt` has no switch. The owner of a site turns those off in [Search Console](https://search.google.com/search-console).
- `searchEngines: false` also keeps the pages out of the search part of most assistants, because those use the same mark.

A site that only some people may read needs [a login](./private-site.md). To be found sooner instead, see [Being found](./being-found.md).

## How an assistant finds the Markdown

Each page, and each file of Markdown, starts by naming `llms.txt`. In a page, readers do not see or hear that line, and search engines leave it out of their snippets.

Some assistants, such as Claude Code, ask for Markdown with `Accept: text/markdown`. `pancakemd dev`, `pancakemd preview` and a site on Vercel then answer with the Markdown at the address of the page itself. GitHub Pages and Netlify serve plain files, so there the assistant gets the page and follows the line at its start. At Cloudflare, [two free rules](./cloudflare.md#markdown-at-the-address-of-a-page) do it.

Agents that look for skills find one in `ard.json`, which every page links to. It tells them to start at `llms.txt`. This needs `site` in the config, and `agentCatalog: false` leaves it out. At the root of a domain the same list is also in `/.well-known/`, and the skill in `/.well-known/agent-skills/`.

At Cloudflare, agents also get [a search of their own](./cloudflare.md#search-for-agents), which answers a question with the sections that fit.
