---
title: Get started
description: Make a site, open it in your browser and change your first page.
seoTitle: "Make a documentation site from Markdown | PancakeMD"
seoDescription: "Make a documentation website with one command, write a page in Markdown and see it in the browser at once. All you need is Node."
keywords: [install, setup, requirements, quickstart]
searches: [install, quickstart]
---

```npm
npx pancakemd new my-docs
cd my-docs
npm install
npm run dev
```

Your site is now at [localhost:4321](http://localhost:4321). That is all there is to install.

Does the first command offer to install and start the site? Press Enter, and you can leave out the other three.

:::requires[Node]
Any version of [Node](https://nodejs.org) that still gets updates is fine, on Linux (also Alpine), macOS or Windows. [Bun](https://bun.sh) from 1.4 works too. Nothing is compiled on your computer.
:::

## Which start fits you

| You have | Do this |
|---|---|
| Nothing yet | The four lines above. Then [build a small site](./first-site.md) in about 15 minutes |
| A repository, a wiki or an Obsidian vault | Run `npx pancakemd dev` in that folder. It [works as it is](./any-folder.md), and nothing in it changes |
| A site in Docusaurus, VitePress, MkDocs, Mintlify, GitBook or [12 other tools](./moving.md) | Let PancakeMD [convert it](./moving.md) |
| An OpenAPI file | Put it in `content/`. It [becomes a page for every endpoint](./api.md) |
| No time to start empty | Copy one of the [four example sites](../examples/index.md) |

## Change your first page

While `npm run dev` runs, open `content/index.md` in your editor. Change a sentence and save it. The page in your browser changes at the same moment.

```ansi file="../_terminal/dev.ansi" title="Terminal"
```

## Add a second page

Every Markdown file in `content/` is a page. Make this one:

```md title="content/guide/install.md"
# Install

:::tip
You can link to other pages by their file: [home](../index.md).
:::
```

It is at `/guide/install/`, and a sidebar appears because there is now something to choose from.

## Put it online

```npm
npm run build
```

This writes plain files to `dist/`, for any web host. [Publishing](./publishing.md) has the steps for GitHub Pages, Netlify, Vercel and Cloudflare.

## What is in the folder

:::files
- my-docs/
  - package.json Installs PancakeMD. Its name becomes the title of the site
  - **content/** Your pages, and the pictures in them
    - index.md The home page
  - [pancakemd.config.ts](../reference/01-config.md) Optional: settings, such as the public address
  - [components/](./components.md) Optional: your own styles and components
  - [variables.yml](./reuse.md#values) Optional: values that many pages use
:::

`pancakemd new` makes the first two. Add the others when you need them, because there is nothing you have to configure.

:::details[Make the files yourself]
```json title="package.json"
{
	"name": "my-docs",
	"scripts": {
		"dev": "pancakemd dev",
		"build": "pancakemd build"
	},
	"dependencies": {
		"pancakemd": "latest"
	}
}
```

```md title="content/index.md"
# My docs

Hello.
```

Keep `node_modules` and `dist` out of git. In a site without a `.gitignore`, `npx pancakemd doctor --fix` writes one.
:::

## When it does not work

Run `npx pancakemd doctor`. It looks at the installation, the settings and the port, and says what to do. Every message that PancakeMD prints is explained under [problems](../reference/08-problems.md).

## Next

:::cards{cols=2}
- [Build a small site](./first-site.md) — From an empty folder to finished docs, step by step
- [What it can do](./features.md) — Every feature, working on one page
- [Writing](./writing.md) — What you can type in a page
- [Components](../components/index.md) — Tabs, steps, charts and the rest
:::
