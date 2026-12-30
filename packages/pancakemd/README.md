# PancakeMD

PancakeMD turns a folder of Markdown into a finished documentation site, with navigation, search, a dark theme and more than thirty components. There is nothing to configure until you want to, and you can change every part.

**[Documentation](https://pancakemd.com/)** · [Get started](https://pancakemd.com/guide/start/) · [Components](https://pancakemd.com/components/) · [Examples](https://pancakemd.com/examples/)

## Start

You need [Node](https://nodejs.org), on Linux, macOS or Windows.

```sh
npx pancakemd new my-docs
cd my-docs
npm install
npm run dev
```

Open the address it prints, change a sentence in `content/index.md` and save. The page changes without a reload.

Have Markdown already? In a project with a `docs` folder or only a `README.md`, `npx pancakemd dev` shows that, and changes nothing in it. [Repositories, wikis and Obsidian vaults](https://pancakemd.com/guide/any-folder/) work too.

## Just Markdown

A few characters in front of ordinary text, and it does more. There is nothing to import.

```md
:::tip
Save the file and look at the browser. The page has changed already.
:::

:::warning[Before you upgrade]
Make a copy of the database.
:::
```

`npx pancakemd build` makes a folder for any host that serves files: finished HTML pages, search that runs in the browser, and a Markdown copy of every page with an `llms.txt`, for [AI assistants](https://pancakemd.com/guide/ai/).

[API pages](https://pancakemd.com/guide/api/) from an OpenAPI file, [versions](https://pancakemd.com/guide/versions/), [languages](https://pancakemd.com/guide/languages/) and a [blog](https://pancakemd.com/guide/blog/) are there when you need them.

## Change any part of it

A file in `components/` with the name of a part replaces that part, and the rest keeps getting updates. More about [styles](https://pancakemd.com/guide/styles/) and [components](https://pancakemd.com/guide/components/).

## Status

Options and component names can still change before 1.0. PancakeMD has the MIT licence.
