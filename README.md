<h1><img src="docs/content/public/icon.svg" width="36" height="36" alt="" align="top"> PancakeMD</h1>

<p><picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/banner-dark.webp">
  <img src=".github/images/banner-light.webp" alt="Flip Markdown into docs. Documentation sites from a folder of Markdown.">
</picture></p>

PancakeMD turns a folder of Markdown into a finished documentation site, with navigation, search, a dark theme and more than thirty components. A thousand pages build in a fifth of a second. There is nothing to configure until you want to, and you can change every part.

**[Documentation](https://pancakemd.com/)** · [Get started](https://pancakemd.com/guide/start/) · [Components](https://pancakemd.com/components/) · [Examples](https://pancakemd.com/examples/) · [Changelog](CHANGELOG.md)

<p><picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/page-dark.webp">
  <img src=".github/images/page-light.webp" alt="A Markdown file, and beside it the page that PancakeMD makes of it, with search, a tip and a table.">
</picture></p>

## Install

You need [Node](https://nodejs.org), on Linux, macOS or Windows.

```sh
npx pancakemd new my-docs
cd my-docs
npm install
npm run dev
```

Open the address it prints, change a sentence in `content/index.md` and save. The page changes without a reload.

<details>
<summary>Do you want the newest code? Make the package yourself.</summary>

<br>

This takes [Bun](https://bun.sh), [Rust](https://rustup.rs) and a few minutes. The file works on the kind of system you make it on.

```sh
git clone https://github.com/Marten-Mrfc/pancakemd.git
cd pancakemd
bun install
bun run build:native
cd packages/pancakemd
npm pack
```

Then run `npm install` with the path of that `.tgz` file in the folder of your site.

</details>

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

:::chart[Hours of daylight]{type=line}
| Month | Amsterdam | Equator |
|---|---|---|
| Jan | 8.2 | 12.1 |
| Mar | 11.7 | 12.1 |
| May | 15.7 | 12.1 |
| Jul | 16.3 | 12.1 |
| Sep | 12.6 | 12.1 |
| Nov | 8.9 | 12.1 |
:::
```

<p><picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/signs-dark.webp">
  <img src=".github/images/signs-light.webp" alt="What the Markdown above becomes: a tip, a warning and a line chart.">
</picture></p>

Tabs, steps, diagrams, code with types on hover, quizzes, image comparisons and the rest are in [all components](https://pancakemd.com/components/).

## Just a folder

This is a whole project:

```text
my-docs/
  package.json
  content/
    index.md
    guide/
      install.md
```

`npx pancakemd build` makes these from it, for any host that serves files:

- A finished HTML page for every file, which also reads well without JavaScript
- Search that runs in the browser, without a service
- A Markdown copy of every page and an `llms.txt`, for [AI assistants](https://pancakemd.com/guide/ai/)
- Smaller versions of your images

[API pages](https://pancakemd.com/guide/api/) from an OpenAPI file, [versions](https://pancakemd.com/guide/versions/), [languages](https://pancakemd.com/guide/languages/) and a [blog](https://pancakemd.com/guide/blog/) are there when you need them. `npx pancakemd check` finds broken links, and `npx pancakemd migrate` [converts a site](https://pancakemd.com/guide/moving/) made with Docusaurus, MkDocs, Mintlify, GitBook or [13 other tools](https://pancakemd.com/guide/moving/).

Let a coding assistant write the pages? `npx skills add Marten-Mrfc/pancakemd` teaches it [how](https://pancakemd.com/guide/ai/#an-assistant-that-writes-your-docs).

## Change any part of it

One line gives the site your colour, in the light and the dark theme:

```css
/* components/brand.css */
:root { --pc-accent: #0a7d5c; }
```

A file in `components/` with the name of a part replaces that part. Everything else stays in the package and keeps getting updates.

| You add | What happens |
|---|---|
| `Aside.css` | Your styles win from the default ones, without `!important` |
| `Aside.tsx` | Your HTML replaces the default |
| `Footer.before.tsx` | Something above the footer, which stays as it is |
| `PriceTable.tsx` | A new component: `<PriceTable />` or `:::price-table` |

More about [styles](https://pancakemd.com/guide/styles/), [components](https://pancakemd.com/guide/components/) and [sharing them between sites](https://pancakemd.com/guide/sharing/).

These four sites come with the package. `npx pancakemd new . --example library` starts from the first one.

<table>
<tr>
<td width="50%" valign="top"><a href="https://pancakemd.com/demo/library/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/content/images/example-library-dark.png"><img src="docs/content/images/example-library.png" alt="Front page of the documentation of a code library"></picture></a><br><b>Library</b><br>A guide and a reference for code</td>
<td width="50%" valign="top"><a href="https://pancakemd.com/demo/api/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/content/images/example-api-dark.png"><img src="docs/content/images/example-api.png" alt="A page about one request of an API, with example code beside it"></picture></a><br><b>API</b><br>Pages from an OpenAPI file</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="https://pancakemd.com/demo/helpcenter/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/content/images/example-helpcenter-dark.png"><img src="docs/content/images/example-helpcenter.png" alt="Front page of a help center with a large search field"></picture></a><br><b>Help center</b><br>Answers for customers</td>
<td width="50%" valign="top"><a href="https://pancakemd.com/demo/handbook/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/content/images/example-handbook-dark.png"><img src="docs/content/images/example-handbook.png" alt="A page of a team handbook about the first week"></picture></a><br><b>Handbook</b><br>How a team works, in the print look</td>
</tr>
</table>

## Speed

One build of the same 1,000 Markdown pages, from nothing:

| Tool | Time |
|---|---|
| **PancakeMD** | **0.19 s** |
| Docusaurus 3.10 | 13.1 s |
| Starlight 0.43 | 15.3 s |
| VitePress 1.6 | 20.8 s |

Medians on 30 December 2026, on a cloud computer with four cores. Docusaurus ran in its faster mode, and VitePress without a sidebar of all pages, which would add about 35 seconds. The [benchmarks](https://pancakemd.com/reference/benchmarks/) have the lowest and highest runs, and compare installs, changes, dev mode and reading too, also where another tool wins.

While you write, a saved page is on the screen in 16 ms, on a site of 10,000 pages. [All measurements](bench/README.md) include what a reader on a slow phone waits for. The other tools do more in places: Docusaurus runs React on the page, and all three have more plugins.

## How it works

A Rust engine reads all pages in parallel, colours the code and keeps the site in memory, so a change reads one file again. Components are TSX that [Bun](https://bun.sh) turns into plain HTML, without React in the browser. Both come with the package.

## Status

PancakeMD is at 0.1. It is tested on Linux, macOS and Windows, but options and component names can still change before 1.0. The [changelog](CHANGELOG.md) says what changed.

Questions and bugs are welcome in [Issues](https://github.com/Marten-Mrfc/pancakemd/issues), and [CONTRIBUTING.md](CONTRIBUTING.md) tells how to build and test. PancakeMD has the [MIT licence](LICENSE).
