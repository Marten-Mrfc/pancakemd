---
title: Publishing
description: Build the site and put it online with GitHub Pages, Netlify, Vercel, Cloudflare or any other host.
seoTitle: "Host docs on GitHub Pages or Netlify | PancakeMD"
seoDescription: "Put a documentation site online with GitHub Pages, Netlify, Vercel, Cloudflare or your own server, with a workflow you can copy."
keywords: [deploy, host, GitHub Pages, SEO]
---

```sh
npx pancakemd build
```

This writes HTML files to `dist/`. Upload that folder to any web host.

To see the result on your own computer first:

```sh
npx pancakemd preview
```

## Set the address

With a public address, the build adds `sitemap.xml`, canonical links, pictures for shared links and full links in `llms.txt`:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	site: "https://docs.example.com",
});
```

Netlify and Vercel tell the build their address, so you can leave it out there. For one build, `pancakemd build --site https://preview.example.com --base /docs/` does the same.

When the site does not live at the root of the domain, set `base` too. For `https://acme.github.io/lantern/` that is `base: "/lantern/"`.

## Put it online

::::tabs{syncKey=host}
:::tab[GitHub Pages]

```yaml title=".github/workflows/docs.yml"
name: Docs

on:
  push:
    branches: [main]

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  publish:
    runs-on: ubuntu-latest
    environment: github-pages
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - run: npm install
      - run: npx pancakemd build --strict
      - uses: actions/upload-pages-artifact@v4
        with:
          path: dist
      - uses: actions/deploy-pages@v4
```

- In the settings of the repository, under **Pages**, set **Source** to **GitHub Actions**. With **Deploy from a branch**, GitHub publishes your README instead.
- `fetch-depth: 0` fetches the whole history. The "last updated" dates come from it.
- To see mistakes beside the lines of a pull request, run [`pancakemd check`](../reference/03-commands.md#check) there.
- `--strict` stops the build when there are warnings, so a broken page does not go online.

A site with many pictures builds faster when GitHub keeps the converted ones. Add this before `npm install`:

```yaml
- uses: actions/cache@v6
  with:
    path: node_modules/.cache/pancakemd
    key: pancakemd-${{ github.run_id }}
    restore-keys: pancakemd-
```

:::
:::tab[Netlify]

Connect the repository, and give these settings:

| Setting | Value |
|---|---|
| Build command | `npx pancakemd build` |
| Publish directory | `dist` |

The build also writes `_headers` and `_redirects`, which Netlify reads. It takes the address from Netlify, so `site` can stay empty.

:::
:::tab[Vercel]

Connect the repository, and give these settings:

| Setting | Value |
|---|---|
| Build command | `npx pancakemd build` |
| Output directory | `dist` |

On Vercel the build also writes `.vercel/output`, with the redirects and how long files may be kept. It takes the address from Vercel, so `site` can stay empty.

:::
:::tab[Cloudflare]

Turn it on in the config:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
	cloudflare: true,
});
```

Then build and publish. The first time, Wrangler asks you to sign in:

```sh
npx pancakemd build
npx wrangler deploy
```

You need no settings file. The site also gets a search for AI agents and an MCP server, and videos play in Safari. [Cloudflare](./22-cloudflare.md) has your own domain, publishing from GitHub, and the rest.

To publish plain files only, use Cloudflare Pages with the build command `npx pancakemd build` and the output folder `dist`.

:::
:::tab[Another host]

Run `npx pancakemd build` and upload `dist/`. If your host lets you choose, show `404.html` for addresses that do not exist. Files in `assets/` have a name that changes with their content, so browsers may keep them forever.

:::
::::

## Only for some people

A site of plain files cannot ask who somebody is, so the host has to. Turn it on there before the first publish, because the search index, `llms.txt` and the Markdown copies hold all of your text too. The host then protects those along with the pages.

| Host | What it has | Where |
|---|---|---|
| Cloudflare | Sign in by email address, by email domain or as a member of your account | The **Access** tab of the Worker, with **All traffic**. [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) has to be set up once for your account |
| Vercel | Sign in with a Vercel account that may open the project, on every plan. A password costs extra | **Settings**, **Deployment Protection**, **All Deployments**. [More](https://vercel.com/docs/deployment-protection) |
| Netlify | One password for everybody, on a Pro plan | **Project configuration**, **General**, **Visitor access**. [More](https://docs.netlify.com/manage/security/secure-access-to-sites/password-protection/) |
| GitHub Pages | Only for organizations with GitHub Enterprise Cloud. On other plans the site is public, also when the repository is private | **Settings**, **Pages**, **GitHub Pages visibility**. [More](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site) |
| Your own server | A password in the settings of the server, such as `auth_basic` in nginx | |

Plans change, so check the page of your host. These are from 31 December 2026.

Open an address such as `/llms-full.txt` in a private window afterwards. You should see a login page, and not your text. `noindex`, `unlisted` and `searchEngines: false` keep a page out of lists, but everybody with the address can still read it.

## Files at the root

Everything in `content/public/` goes to the root of the site as it is, for example `content/public/CNAME` or a [`security.txt`](https://www.rfc-editor.org/rfc/rfc9116) in `content/public/.well-known/`. Your own `robots.txt` replaces the one from the build. Your own `_headers` and `_redirects` are added to it.

Other files in `content/` are only published when a page, a component or the config uses them. The build lists what it left out.

## Icon and shared links

Put `icon.svg` or `icon.png` in `content/`. Without one, the logo is used, and otherwise the first letter of the site name.

Chat apps and social media show a picture with a shared link. If `site` is set, the build draws one with the name and description of the site. With `socialImages: true` in the config, every page gets its own, with its title and section. The first build then takes 1 to 3 seconds longer per 1,000 pages, and later builds use the pictures again. A picture that the engine can't draw, such as one with Japanese text or a drawing of your own, takes longer.

To use your own for the whole site, put `social.png` in `content/public/` and leave `socialImages` out, or change the drawing with your own [`SocialCard.tsx`](./06-components.md). One page can have its own picture with `image` in its [frontmatter](../reference/02-frontmatter.md#search-engines-and-sharing).

## Tell search engines what changed

Search engines find a new page by themselves, after hours or weeks. Bing, Yandex, Naver and Seznam also take a message, through [IndexNow](https://www.indexnow.org). ChatGPT and other assistants use some of these too.

Set `indexNow: true` and `site` in the config, and publish the site once. After each later publish, run:

```sh
npx pancakemd indexnow
```

It sends the pages that changed in the last week. [The command](../reference/03-commands.md#indexnow) has options for more. Google does not take part: add your `sitemap.xml` in [Search Console](https://search.google.com/search-console) once.

[Who may read your site](./19-ai.md#who-may-read-your-site) has the switches to stay out of search engines and AI.

## Moved pages

When a page moves, put its old address in the frontmatter of the new page:

```md
---
redirectFrom: /install/
---
```

Use `redirects` in the [config](../reference/01-config.md#publishing) if the page went to another site.

## How pages load

A page shows its text after one download, because the styles it needs are in the page itself. Scripts, search and pictures further down come after that. Chrome also prepares the next page before the click:

- when the pointer rests on a link
- when the link to the next page comes on a phone's screen, or a search result is selected
- on a phone, for links in the text that are on the screen, except in long lists and pages full of cards

All of this stops for readers who save data. To measure your site, run Lighthouse on `pancakemd preview`: it compresses and caches files as a good host does.

:::details[What the styles in the page cost]
They make each page about 55 kB larger on your host, or 12 kB for the reader. Sites of more than 2,000 pages link to one stylesheet instead. `inlineStyles` in the [config](../reference/01-config.md#publishing) decides it yourself.
:::

## What else comes with it

- [AI assistants](./19-ai.md) get every page as Markdown, and a list of all pages.
- [Cloudflare](./22-cloudflare.md) can add a search for agents, an MCP server and stored feedback.
- [Print, offline and feedback](./20-print-offline.md) are each one line in the config.
