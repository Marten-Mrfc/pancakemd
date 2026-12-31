---
title: Get started
description: Install PancakeMD and see your first page in the browser.
seoTitle: "Make a documentation site from Markdown | PancakeMD"
seoDescription: "Make a documentation website with one command, write a page in Markdown and see it in the browser at once. All you need is Node."
keywords: [install, setup, requirements]
---

:::requires[Node]
Any version of [Node](https://nodejs.org) that still gets updates is fine, and [Bun](https://bun.sh) from 1.4 works too. Everything else comes with the package, for Linux (also Alpine), macOS and Windows. There is nothing to compile.
:::

## Make a site

:::steps

### Create it

```npm
npx pancakemd new my-docs
```

You get a folder with one page, a `package.json` and a `.gitignore`. Without a name, `pancakemd new` asks where the site goes and what you start with, and can do the next step for you.

### Start it

```npm
cd my-docs
npm install
npm run dev
```

```ansi file="../_terminal/dev.ansi" title="Terminal"
```

### Change something

Open the address, change a sentence in `content/index.md` and save. The page in your browser changes at once.

:::

Would you rather fill in a site that is already there? Start from one of the [four examples](../examples/index.md).

## Add a page

Every Markdown file in `content` is a page. Make this one:

```md title="content/guide/install.md"
# Install

:::tip
You can link to other pages by their file: [home](../index.md).
:::
```

It is in the sidebar right away, and at `/guide/install/`. [Pages and navigation](./03-navigation.md) explains order and groups, and [writing](./02-writing.md) what you can type.

## Put it online

```npm
npm run build
```

This makes plain files in `dist/`, for any web host. [Publishing](./08-publishing.md) has the steps for GitHub Pages, Netlify, Vercel and Cloudflare.

## What is in the folder

:::files
- my-docs/
  - package.json Installs PancakeMD. Its name is the title of the site
  - **content/** Your pages, and the images they use
    - index.md
  - pancakemd.config.ts If you like: options, such as the public address
  - components/ If you like: your own components and styles
  - variables.yml If you like: values used on many pages
:::

Only the first two are needed. The others are explained in [config](../reference/01-config.md), [changing components](./06-components.md) and [variables](./02-writing.md#variables).

:::details[Write the two files yourself]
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
:::

:::details[Use it in a repository with git]
`npx pancakemd new` writes a `.gitignore` that leaves out `node_modules` and `dist`. In a site that has none, `npx pancakemd doctor --fix` does that for you.
:::

## You have docs already

Run this in the folder of your project. It needs no `content` folder, and changes nothing:

```sh
npx pancakemd dev
```

A repository with a `docs/` folder or only a `README.md`, a wiki and an Obsidian vault [work as they are](./18-any-folder.md). To take a site from Docusaurus, VitePress, Starlight or MkDocs along, [move it](./09-moving.md).
