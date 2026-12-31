---
title: Cloudflare
description: What a site at Cloudflare gets on top of the pages, from a search for AI agents to stored feedback, and what it costs.
seoTitle: "Docs on Cloudflare Workers with search for agents | PancakeMD"
seoDescription: "Publish documentation on Cloudflare Workers with a search for AI agents, an MCP server and reader feedback, on the free plan."
keywords: [cloudflare, workers, wrangler, search for agents, ai search, mcp, d1, markdown for agents, waf]
---

PancakeMD makes plain files, so a site works anywhere. At Cloudflare, a small program can run in front of them. `cloudflare: true` writes that program, and the settings to publish it with the site:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
	cloudflare: true,
});
```

```sh
npx pancakemd build
npx wrangler deploy
```

| What you get | Address | Turn it off or on |
|---|---|---|
| [Search for AI agents](#search-for-agents) | `/.well-known/search?q=` | On, `search: false` turns it off |
| [MCP server](#mcp-server) | `/mcp` | On, `mcp: false` turns it off |
| [Stored feedback](#stored-feedback) | Below each page | Off, `feedback: true` turns it on |
| Videos in Safari, which wants them in parts | | On when the site has `.mp4` or `.webm` files |
| A lasting redirect from `/page` to `/page/` | | Always, for the first 2,000 pages |

Other hosts ignore all of this, so you can leave the option on when you move away.

## Your own domain

When your domain is at Cloudflare, `domain: true` puts the site on the address in `site`. The first deploy makes the DNS record and the certificate:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
	cloudflare: { name: "lantern-docs", domain: true },
});
```

It fails when that name already has a DNS record, so remove the old one first. Without `domain`, the site is at `lantern-docs.<your account>.workers.dev`. `name` is the title of the site if you leave it out. After you change it, the next deploy makes a second Worker beside the first.

## Search for agents

An AI agent that looks for one thing should not have to read your whole site. It can ask:

```sh
curl "https://docs.example.com/.well-known/search?q=change+the+colours"
```

The answer is Markdown, with the text of the sections that fit and a link to each. Every page names the address in its head, and so does the skill in `ard.json`. The [`QUERY` method](https://www.rfc-editor.org/rfc/rfc10008) works too. Try it on [this site](https://pancakemd.com/.well-known/search?q=change+colours).

The address and the form are those of [Search for Agents](https://developers.cloudflare.com/ai-search/how-to/search-for-agents/), a feature that Cloudflare has itself. You can use either:

| | PancakeMD's | Cloudflare's |
|---|---|---|
| Finds | Words, with typing errors and your [synonyms](./11-search.md) | Words and meaning |
| Up to date | At once, it is part of the build | After Cloudflare has read the site again |
| Costs | Nothing apart from the request | 1,000 searches a month are included, then $0.75 for each 1,000 (December 2026) |

For Cloudflare's, set `cloudflare: { search: false }`, publish, and turn on **Search for Agents** in the overview of your domain at Cloudflare.

## MCP server

Coding assistants can connect to the site itself, with nothing to install. For most of them this is enough:

```json title=".mcp.json"
{
	"mcpServers": {
		"lantern-docs": { "type": "http", "url": "https://docs.example.com/mcp" }
	}
}
```

In Claude Code, `claude mcp add --transport http lantern-docs https://docs.example.com/mcp` does the same. The assistant gets the tools `search_docs` and `read_page`, as with [`pancakemd mcp`](../reference/03-commands.md#mcp). Anyone can use them, and they only read what is public.

If you have a page at `/mcp/`, people still get that page.

On a site with languages or versions, both the search and the MCP server use the main language of the newest version.

## Stored feedback

`feedback: true` asks "Was this page helpful?" below each page, and keeps the answers in a [D1 database](https://developers.cloudflare.com/d1/) of your own:

```ts title="pancakemd.config.ts"
export default defineConfig({
	cloudflare: { feedback: true },
});
```

The first deploy makes the database, with your name and `-feedback` behind it. To read the answers, open it in the Cloudflare dashboard under **D1**, and run this in the console:

```sql
SELECT date, page, helpful, message FROM feedback ORDER BY date DESC LIMIT 50
```

It has the date, the page, yes or no, and what the reader wrote, and nothing about who that was. A message comes as a second row, after the answer. One address can send ten answers a minute. If you set [`feedback`](./20-print-offline.md#reader-feedback) to an address, answers go there instead.

## Markdown at the address of a page

Some assistants ask for a page with `Accept: text/markdown`. A rule at Cloudflare can give them the Markdown copy. It is free, and for this you need your own domain. Under **Rules**, make two **URL rewrite rules** that rewrite the path to a dynamic value:

| When | Rewrite the path to |
|---|---|
| `http.request.uri.path eq "/" and any(http.request.headers["accept"][*] contains "text/markdown")` | `"/index.md"` |
| `http.request.uri.path ne "/" and ends_with(http.request.uri.path, "/") and any(http.request.headers["accept"][*] contains "text/markdown")` | `concat(substring(http.request.uri.path, 0, -1), ".md")` |

Leave out the folders that have no copies, such as `/print/`.

## Publish from GitHub

Make an API token at Cloudflare from the template **Edit Cloudflare Workers**, and save it in the repository as the secret `CLOUDFLARE_API_TOKEN`, with your account ID as `CLOUDFLARE_ACCOUNT_ID`. With `feedback: true`, the token also needs **D1: Edit**.

```yaml title=".github/workflows/docs.yml"
name: Docs

on:
  push:
    branches: [main]

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - run: npm install
      - run: npx pancakemd build --strict
      - run: npx wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
```

Cloudflare can also build the site itself, from **Workers & Pages** in the dashboard. Give it the same two commands.

## What it costs

Pages and all other files are free without a limit, because they go out without the program. The program runs for searches, the MCP server, feedback and videos. The free plan has 100,000 of those requests a day. After that they get an error until the next day, and the pages stay online.

The free plan also gives each request 10 milliseconds of processor time. A search in a site of 80 pages took 2 to 5 on our computer, and in one of 3,000 pages up to 12. For a site that large, count on the paid plan or use Cloudflare's search.

## With a firewall

A rule at Cloudflare that blocks everything except `GET` also blocks these. Let them through:

- `POST` on `/mcp`
- `QUERY` on `/.well-known/search`
- `POST` on `/_feedback`

Do not turn on **Block AI bots** when you want assistants to find your docs. [Who may read your site](./19-ai.md#who-may-read-your-site) is about what PancakeMD asks of them.

## Your own settings

The build writes `.wrangler/pancakemd/wrangler.json` and `worker.js`. Leave `.wrangler/` out of git.

If the project, or a folder around it, has a `wrangler.jsonc` of its own, Wrangler reads that one. Then publish with:

```sh
npx wrangler deploy --config .wrangler/pancakemd/wrangler.json
```

To combine the two, point your own file at the code with `"main": ".wrangler/pancakemd/worker.js"`, and copy `assets` and what else you need from the one that the build wrote. Paths in it start from its own folder.
