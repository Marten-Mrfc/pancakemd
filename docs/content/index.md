---
title: Flip Markdown into docs.
seoTitle: "PancakeMD: documentation sites from a folder of Markdown"
description: PancakeMD turns a folder of Markdown files into a fast documentation website, with search, a sidebar and a dark theme. It works without a config file.
layout: home
image: /social.png
---

[Make your first site](./guide/01-start.md)

```sh
npx pancakemd new my-docs
```

Free, with the MIT licence. Runs on Linux, macOS and Windows. All you need is [Node](https://nodejs.org).

<Proof>

```md file="./_home/retries.md"
```

::include{file=_home/retries.md}

Scroll, or drag the line. This is one file of [an example site](https://pancakemd.com/demo/library/guide/retries/) that you can open and try.

</Proof>

## A running site in 7 seconds

Three steps, timed on a fast line with nothing downloaded before. The fourth makes the files that you put online.

:::::stages
### Make it

```sh
npx pancakemd new my-docs
```

You get a folder with one page and a `package.json`.

4.4 s

### Install it

```sh
cd my-docs
npm install
```

One package, ready to use on every system.

2.2 s

### Write

```sh
npm run dev
```

Your site is at `localhost:4321`. Save a file, and the page in your browser changes.

0.3 s

### Publish

```sh
npm run build
```

Plain HTML in `dist/`, for [GitHub Pages, Netlify, Vercel, Cloudflare](./guide/08-publishing.md) or your own server.

0.2 s
:::::

## 1,000 pages in 0.19 seconds

That is 109 times as fast as VitePress with the same pages. And 10,000 pages take 1.4 seconds.

:::race
| Tool | Seconds |
|---|---|
| PancakeMD | 0.19 |
| Zensical | 9.85 |
| Docusaurus | 13.1 |
| Starlight | 15.3 |
| VitePress | 20.8 |
:::

:::scores
| Less is better | PancakeMD | VitePress | Docusaurus | Starlight |
|---|---|---|---|---|
| Save a file and see it | 16 ms | 84 ms | 0.61 s | 1.6 s |
| Build again after one change | 0.12 s | 21.4 s | 8.2 s | 11.7 s |
| Install for the first time | 3.1 s | 9.0 s | 46.6 s | 20.4 s |
| Show the text on a slow phone | 0.39 s | 1.48 s | 0.78 s | 0.60 s |
:::

[See all benchmarks](./reference/07-benchmarks.md), with seven other tools measured in the same way.

Medians of 30 December 2026 on four cores, except for the 10,000 pages, which were built once. It is the code of that day, a few hours before version 0.1.0. VitePress ran without a sidebar of all pages. With one it takes 56.1 seconds. Hugo builds the bare text in 0.66 seconds, and in 33.7 with the Hextra theme.

## Built in from the first page

Everything here is in the package, and works together.

:::facts
- [Finds it, typos and all](./guide/11-search.md) Search opens with Ctrl K and runs in the browser, for free.
- [Turns an OpenAPI file into pages](./guide/12-api.md) With examples in 7 languages, and a button that sends the request.
- [Tells you which link is broken](./reference/03-commands.md) And repairs it for you with `--fix`.
- [Opens at once](./reference/07-benchmarks.md#read) A whole page of this site. On a slow phone you read it after 0.4 seconds.
- [Keeps every version](./guide/14-versions.md) From your Git tags, and in [every language](./guide/13-languages.md) you write.
- [Works for everyone](./guide/17-accessibility.md) Made to meet WCAG 2.2 AA, with the keyboard too.
- [Speaks to AI](./guide/19-ai.md) Assistants get each page as Markdown.
- [Looks good when shared](./guide/08-publishing.md) Every page has its own picture, made for you.
:::

## Type a table, get a chart

This one is live. Change a number or a name, and look at the chart.

:::live
```md
:::chart[Pancakes eaten]
| Day       | Pancakes |
|-----------|----------|
| Monday    | 3        |
| Tuesday   | 5        |
| Wednesday | 4        |
| Thursday  | 9        |
| Friday    | 14       |
:::
```

::::chart[Pancakes eaten]
| Day | Pancakes |
|---|---|
| Monday | 3 |
| Tuesday | 5 |
| Wednesday | 4 |
| Thursday | 9 |
| Friday | 14 |
::::
:::

:::::more
### Arrows become a diagram

````md
```mermaid
flowchart LR
  A[Pull request] --> B{Tests pass?}
  B -->|yes| C[Staging]
  B -->|no| D[Fix]
  D --> A
```
````

```mermaid
flowchart LR
  A[Pull request] --> B{Tests pass?}
  B -->|yes| C[Staging]
  B -->|no| D[Fix]
  D --> A
```

### A list becomes a quiz

```md
:::quiz[What is status 503?]
- [ ] A wrong address
- [x] A busy server
- [ ] A lost password
:::
```

:::quiz[What is status 503?]
- [ ] A wrong address
- [x] A busy server
- [ ] A lost password
:::

### A formula becomes readable

```md
$$
t = \frac{20.8}{0.19} \approx 109
$$
```

$$
t = \frac{20.8}{0.19} \approx 109
$$
:::::

[See all components](./components/index.md)

## Make it look like yours

One line sets the colour of every link, button and mark. Pick one.

::::paint
A job that fails is [tried again](./index.md), and waits longer each time.

:::tip[Nothing to set up]
Every queue gets five attempts.
:::

<Steps>

1. Add the job to a queue.
2. Start a worker.

</Steps>
::::

To change more, put a file with the same name in `components/`. It [replaces that part](./guide/06-components.md), and everything else keeps getting updates. These sites are made that way:

:::looks
[![A page of an API reference, with its fields on the left and a request and a response on the right](./images/home-api.png){dark=./images/home-api-dark.png}](https://pancakemd.com/demo/api/)

API reference

[![A page of a help center that asks whether you can charge a fee for a missed appointment](./images/home-help.png){dark=./images/home-help-dark.png}](https://pancakemd.com/demo/helpcenter/)

Help center

[![A page of a team handbook about time off, in black on white with a serif](./images/home-handbook.png){dark=./images/home-handbook-dark.png}](https://pancakemd.com/demo/handbook/)

Team handbook
:::

## Already have docs?

You can look at the result first, and decide after that.

:::::ways
### In a folder of Markdown

```sh
npx pancakemd dev ./my-project
```

A repository, a wiki or an Obsidian vault works as it is. Your folder stays as it is. [What it understands](./guide/18-any-folder.md)

### In another docs tool

```sh
npx pancakemd migrate ./old ./new
```

For Docusaurus, VitePress, Starlight and MkDocs. Your sidebar and addresses come along. We tried it on the docs of four real projects, together 722 pages. [How to move](./guide/09-moving.md)
:::::

## Good to know

:::details[Is it really free?]{name=know open}
Yes. The licence is MIT, so your company can use it too. There is no paid version and no account.
:::

:::details[Is it ready for my real docs?]{name=know}
This site and four complete examples run on it, and more than 1,200 tests check every change. Until 1.0 an update can rename an option, and the [changelog](./reference/06-changelog.md) tells you which.
:::

:::details[Do I have to know React?]{name=know}
No. You write Markdown, and your readers get HTML without a framework. Only when you want to replace a part of the page do you write a component in TSX.
:::

:::details[Do my pages stay mine?]{name=know}
Yes. They are Markdown files in your own folder, and you can read them on GitHub or take them to another tool.
:::

:::details[What can I make with it?]{name=know}
Product docs, an API reference, a help center, a handbook, a blog or a changelog. There is [a complete example](./examples/index.md) of the first four, and you can start from any of them.
:::

## Your docs are 7 seconds away.

[Make your first site](./guide/01-start.md)

```sh
npx pancakemd new my-docs
```
