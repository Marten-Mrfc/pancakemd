---
title: Publishing
description: Build the site and put it online with GitHub Pages, Netlify, Vercel, Cloudflare or any other host.
seoTitle: "Host docs on GitHub Pages or Netlify | PancakeMD"
seoDescription: "Put a documentation site online with GitHub Pages, Netlify, Vercel, Cloudflare or your own server, with a workflow you can copy."
keywords: [deploy, host, put it online, GitHub Pages, netlify, vercel, nginx, hosting, ci]
boost: 1.5
searches: [deploy, put it online, github pages, netlify]
---

```sh
npx pancakemd build
```

This writes the whole site to `dist/`, as plain files. Any host that serves files can publish it. To see it first as your readers will, run `npx pancakemd preview`.

## Which host

| Host | Choose it when |
|---|---|
| [GitHub Pages](#github-pages) | Your repository is public and on GitHub. Free, and nothing to sign up for |
| [Cloudflare](#cloudflare) | You want the [extras](./cloudflare.md): a search for AI agents, an MCP server, stored feedback |
| [Netlify](#netlify-and-vercel) or [Vercel](#netlify-and-vercel) | You have other sites there, or want a preview of every pull request |
| [Your own server](#any-other-host) | You have one |

They all show the same site. Is it [only for some people](./private-site.md)? Then that decides where it can go.

## GitHub Pages

```sh
npx pancakemd add github-pages
```

This writes the address in your config, and a workflow that publishes the site when you push. It also builds each pull request, and stops it on a broken link. What is left for you is one setting at GitHub, and the command gives you the link to it.

### Or write it yourself

Fill this in, and the files below are right for your repository:

:::try[Your repository]
- `YOUR_NAME`: Name or organization on GitHub, such as `acme`
- `YOUR_REPO`: Name of the repository, such as `lantern`
:::

<Steps>

1. Tell PancakeMD the address. GitHub puts the site in a folder with the name of the repository, and that is `base`:

   ```ts title="pancakemd.config.ts"
   import { defineConfig } from "pancakemd";

   export default defineConfig({
   	site: "https://YOUR_NAME.github.io",
   	base: "/YOUR_REPO/",
   });
   ```

2. Add this workflow:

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
             fetch-depth: 0 # (1)
         - run: npm install
         - run: npx pancakemd build --strict # (2)
         - uses: actions/upload-pages-artifact@v5
           with:
             path: dist
         - uses: actions/deploy-pages@v5
   ```

   1. Fetches the whole history. The "last updated" dates and older [versions](./versions.md) come from it.
   2. Stops when there are warnings, so a broken page does not go online.

3. Open `https://github.com/YOUR_NAME/YOUR_REPO/settings/pages`, and set **Source** to **GitHub Actions**. With **Deploy from a branch**, GitHub publishes your README instead.

4. Push to `main`. After about a minute the site is at `https://YOUR_NAME.github.io/YOUR_REPO/`.

</Steps>

:::details[Your own domain]
Fill it in at **Custom domain** on the same settings page, and [make the DNS record](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site) that GitHub asks for. Then the site is no longer in a folder, so take `base` out:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
});
```
:::

:::details[A site with many pictures]
It builds faster when GitHub keeps the converted ones. Add this before `npm install`:

```yaml
- uses: actions/cache@v6
  with:
    path: node_modules/.cache/pancakemd
    key: pancakemd-${{ github.run_id }}
    restore-keys: pancakemd-
```
:::

## Netlify and Vercel

Connect the repository, and give these two settings:

| Setting | Value |
|---|---|
| Build command | `npx pancakemd build` |
| Publish or output directory | `dist` |

Both tell the build their address, so you can leave `site` out. The build writes the redirects and how long files may be kept in the form that each of them reads.

## Cloudflare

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

The first time, Wrangler asks you to sign in. You need no settings file. [Cloudflare](./cloudflare.md) has your own domain, publishing from GitHub, and what you get on top.

To publish plain files only, use Cloudflare Pages with the build command `npx pancakemd build` and the output folder `dist`.

## Any other host

Upload everything in `dist/`. If your host lets you choose:

- show `404.html` for addresses that do not exist
- let browsers keep files in `_pancakemd/` forever, because their names change with their content

:::details[An example for nginx]
```nginx
server {
	root /var/www/docs;
	error_page 404 /404.html;

	location / {
		try_files $uri $uri/ =404;
	}

	location /_pancakemd/ {
		add_header Cache-Control "public, max-age=31536000, immutable";
	}
}
```
:::

## Set the address

`site` is the public address. With it, the build adds `sitemap.xml`, canonical links, feeds, pictures for shared links and full links in `llms.txt`:

```ts title="pancakemd.config.ts"
export default defineConfig({
	site: "https://docs.example.com",
});
```

`base` is for a site that is not at the root of its domain, such as `base: "/docs/"`. For one build, `pancakemd build --site https://preview.example.com --base /docs/` does the same.

## Show what a change does to the site

Somebody who reviews a pull request sees Markdown, and has to imagine the pages. Build them with the changes marked:

```sh
npx pancakemd build --compare origin/main
```

Words, blocks and lines of code that are new or gone are marked on the pages. A bar at the bottom lists the pages that changed, moved or went away, and leads from one change to the next. Search engines are asked to stay out. The next normal build has no marks.

It needs the history of git. In GitHub Actions, check out with `fetch-depth: 0`, and publish the result as your host does previews. The list of changed pages then also stands on the page of the run.

## Files at the root

Everything in `content/public/` goes to the root of the site as it is: a file that proves the domain is yours, or a [`security.txt`](https://www.rfc-editor.org/rfc/rfc9116) in `.well-known/`. Your own `robots.txt` replaces the one from the build. Your own `_headers` and `_redirects` are added to it.

## Before the first time

:::checklist[Ready to go online]
- [ ] `npx pancakemd check` finds nothing
- [ ] `site` is set, and `base` if the site is in a folder
- [ ] There is an icon: `content/icon.svg` or `icon.png`
- [ ] You looked at it on a phone: `npx pancakemd preview --host`
- [ ] Nothing in `content/` is secret, also not in `content/data/`
:::

## Next

- [Be found and shared](./being-found.md): search engines, pictures for shared links and moved pages
- [Keep your docs right](./checking.md): find mistakes before they go online

:::details[How pages load]
A page shows its text after one download, because the styles it needs are in the page itself. Scripts, search and pictures further down come after that. Chrome also prepares the next page before the click, for example when the pointer rests on a link. That stops for readers who save data.

The styles make each page about 55 kB larger on your host, or 12 kB for the reader. Sites of more than 2,000 pages link to one stylesheet instead. [`inlineStyles`](../reference/01-config.md#publishing) decides it yourself.

To measure your site, run Lighthouse on `pancakemd preview`: it compresses and caches files as a good host does.
:::
