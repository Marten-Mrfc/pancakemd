---
title: Extras at Cloudflare
sidebarLabel: Cloudflare
description: A search for AI agents, an MCP server and stored feedback, on the free plan of Cloudflare.
seoTitle: "Docs on Cloudflare Workers with search for agents | PancakeMD"
seoDescription: "Publish documentation on Cloudflare Workers with a search for AI agents, an MCP server and reader feedback, on the free plan."
keywords: [cloudflare, workers, wrangler, search for agents, ai search, mcp, d1, markdown for agents, waf]
---

A site of PancakeMD is plain files, and works at any host. At Cloudflare, a small program can also answer questions in front of those files. One line writes that program and its settings:

```ts title="pancakemd.config.ts" {3}
export default defineConfig({
	site: "https://docs.example.com",
	cloudflare: true,
});
```

`npx pancakemd add cloudflare` writes it for you, and asks about your domain and stored feedback. Publish with these two commands. The first time, Wrangler asks you to sign in:

```sh
npx pancakemd build
npx wrangler deploy
```

## What you get

| | Where | From the start |
|---|---|---|
| [Search for AI agents](#search-for-agents) | `/.well-known/search?q=` | On. `search: false` turns it off |
| [MCP server](#mcp-server) | `/mcp` | On. `mcp: false` turns it off |
| [Stored feedback](#stored-feedback) | Below each page | Off. `feedback: true` turns it on |
| Videos in parts, as Safari wants them | `.mp4` and `.webm` files | On when you have them |
| A lasting redirect from `/page` to `/page/` | The first 2,000 pages | Always on |

Other hosts ignore the option, so nothing breaks when you move away.

## Your own domain

Is your domain at Cloudflare? Then `domain: true` puts the site on the address in `site`:

```ts title="pancakemd.config.ts" {3}
export default defineConfig({
	site: "https://docs.example.com",
	cloudflare: { name: "lantern-docs", domain: true },
});
```

The first deploy makes the DNS record and the certificate. It fails when that name already has a DNS record, so remove the old one first.

Without `domain`, the site is at `lantern-docs.<your account>.workers.dev`. `name` is the title of your site if you leave it out. Choose it once: after a change, the next deploy makes a second Worker beside the first.

## Publish from GitHub

<Steps>

1. Make an API token at Cloudflare, from the template **Edit Cloudflare Workers**. For stored feedback it also needs **D1: Edit**.
2. Save it in your repository as the secret `CLOUDFLARE_API_TOKEN`, and the ID of your account as `CLOUDFLARE_ACCOUNT_ID`.
3. Add this workflow:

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

</Steps>

Cloudflare can also build the site itself, from **Workers & Pages** in its dashboard. Give it the same two commands.

## Search for agents

An AI agent that looks for one thing should not have to read your whole site. It can ask for it:

```sh
curl "https://docs.example.com/.well-known/search?q=change+the+colours"
```

The answer is Markdown: the sections that fit, each with a link. [Ask this site something](https://pancakemd.com/.well-known/search?q=change+colours). Agents find the address in the head of every page and in `ard.json`. The [`QUERY` method](https://www.rfc-editor.org/rfc/rfc10008) works too.

Cloudflare has the same feature itself, as [Search for Agents](https://developers.cloudflare.com/ai-search/how-to/search-for-agents/), at the same address. Use one of the two:

| | PancakeMD's | Cloudflare's |
|---|---|---|
| Finds | Words, with typing errors and your [synonyms](./search.md) | Words and meaning |
| Up to date | At once, as part of the build | After Cloudflare has read the site again |
| Costs | Nothing apart from the request | 1,000 searches a month are included, then $0.75 for each 1,000 (December 2026) |

For Cloudflare's, set `cloudflare: { search: false }`, publish, and turn on **Search for Agents** in the overview of your domain.

## MCP server

Coding assistants can connect to your site, and search and read it while they work. Nobody has to install anything:

::::tabs
:::tab[Claude Code]
```sh
claude mcp add --transport http lantern-docs https://docs.example.com/mcp
```
:::
:::tab[Other assistants]
```json title=".mcp.json"
{
	"mcpServers": {
		"lantern-docs": { "type": "http", "url": "https://docs.example.com/mcp" }
	}
}
```
:::
::::

The assistant gets the tools `search_docs` and `read_page`. Anyone can use them, and they only read what is public. If you have a page at `/mcp/`, people still get that page.

On a site with languages or versions, this and the search use the main language of the newest version.

## Stored feedback

`cloudflare: { feedback: true }` asks "Was this page helpful?" below each page, and keeps the answers in a [D1 database](https://developers.cloudflare.com/d1/) of your own. The first deploy makes it, with the name of your site and `-feedback` behind it.

To read the answers, open the database in the Cloudflare dashboard under **D1**, and run this in the console:

```sql
SELECT date, page, helpful, message FROM feedback ORDER BY date DESC LIMIT 50
```

A row has the date, the page, yes or no, and what the reader wrote. It has nothing about who that was. A message comes as a second row, after the answer. One address can send ten answers a minute.

If you set [`feedback`](./feedback.md) to an address, answers go there instead.

## Markdown at the address of a page

Some assistants ask for a page with `Accept: text/markdown`. On your own domain, a free rule at Cloudflare can give them the Markdown copy. Under **Rules**, make two **URL rewrite rules** that rewrite the path to a dynamic value:

| When | Rewrite the path to |
|---|---|
| `http.request.uri.path eq "/" and any(http.request.headers["accept"][*] contains "text/markdown")` | `"/index.md"` |
| `http.request.uri.path ne "/" and ends_with(http.request.uri.path, "/") and any(http.request.headers["accept"][*] contains "text/markdown")` | `concat(substring(http.request.uri.path, 0, -1), ".md")` |

Leave out folders that have no copies, such as `/print/`.

## What it costs

Pages and other files are free without a limit, because they go out without the program. The program runs for searches, the MCP server, feedback and videos. The free plan has 100,000 of those requests a day. After that they get an error until the next day, and the pages stay online.

The free plan also gives each request 10 milliseconds of processor time. A search in a site of 80 pages took 2 to 5 on our computer, and in one of 3,000 pages up to 12. For a site that large, count on the paid plan or use Cloudflare's search.

## When something is in the way

:::details[A firewall rule that only lets `GET` through]
It blocks these, so make an exception for them:

- `POST` on `/mcp`
- `QUERY` on `/.well-known/search`
- `POST` on `/_feedback`

Leave **Block AI bots** off when assistants should find your docs. [Who may read your site](./ai.md#who-may-read-your-site) has what PancakeMD asks of them.
:::

:::details[Your project has a `wrangler.jsonc` of its own]
Wrangler then reads that one. Publish with the file that the build wrote:

```sh
npx wrangler deploy --config .wrangler/pancakemd/wrangler.json
```

To combine the two, point your own file at the code with `"main": ".wrangler/pancakemd/worker.js"`, and copy `assets` and what else you need from the one of the build. Paths in it start from its own folder. Leave `.wrangler/` out of git.
:::
