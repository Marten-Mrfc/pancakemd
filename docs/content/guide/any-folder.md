---
title: Files you already have
description: Open a repository, an Obsidian vault, a wiki, notebooks or the docs of another tool as a site, without changing a file.
seoTitle: "Website from an Obsidian vault or repo | PancakeMD"
seoDescription: "Turn an Obsidian vault, a GitHub repository, a wiki or Jupyter notebooks into a website with one command, without changing a file."
keywords: [readme, jupyter, notebook, ipynb, github, wiki, obsidian, vault, wikilinks, mdbook, gitbook, docsify, hugo, jekyll, zola, quarto, rmarkdown, bookdown, docfx, microsoft learn, myst, sphinx, jupyter book, mintlify, nextra, callouts, encoding]
searches: [obsidian, wiki, notebook]
---

Run PancakeMD in the folder. It needs no config file, and changes none of your files:

```sh
npx pancakemd dev ./my-project
```

Go to what you have: [a repository](#a-repository), [Obsidian or a wiki](#notes-from-obsidian-and-wikis), [notebooks](#jupyter-notebooks), [an export of Notion](#exports-of-notion), [several languages](#more-than-one-language) or [the docs of another tool](#folders-of-other-tools).

## A repository

`README.md` is the first page, unless `docs/` has an `index.md` or `README.md` of its own. The site gets the name of the repository, unless `package.json` or the config gives another.

Is the repository on GitHub, GitLab, Bitbucket or Codeberg? Then links keep working:

| A link to | Leads to |
|---|---|
| A Markdown file in the docs | Its page |
| Another file, such as `../src/main.rs` or `LICENSE` | That file on the code host |
| A picture outside the docs | A copy in the build. Only pictures that a page shows are copied |

Files that only point to somewhere outside the repository are left out. So a repository that you download cannot publish other files of your computer.

## Notes from Obsidian, and wikis

| You write | You get |
|---|---|
| `[[Page]]`, `[[Page#Heading]]`, `[[Page\|text]]` | A link. The page can be in any folder |
| `![[picture.png\|300]]` | The picture, 300 pixels wide |
| `![[Page]]`, `![[Page#Heading]]` | The text of that page, or of that part |
| `> [!tip]- Title` | An [aside](../components/asides.md) that opens with a click |
| `%% text %%` | Nothing, because it is a comment |

Comments, and links to any folder, need the `.obsidian` folder that Obsidian makes. A kind of callout that PancakeMD does not have, such as `[!recipe]`, becomes a note with that word as its title.

Links on a GitHub wiki, where the text comes first, work too.

## Jupyter notebooks

A `.ipynb` file is a page. It has the text, the code with its colours, and below the code what it gave: text, tables, pictures, formulas and errors. PancakeMD does not run the code of a notebook, so save it with its results.

Widgets and charts that need a script show their plain text instead. The tags `remove-cell`, `remove-input` and `remove-output` of Jupyter Book work.

## Exports of Notion

Unpack the export and start PancakeMD in its folder. Callouts become asides, the properties of a page stand below its title, and a database is a page with a table that links to its pages. Addresses keep only the last four signs of the long ids.

## More than one language

| You have | You get |
|---|---|
| `README.ja.md` or `guide-pt_BR.md` beside the original | Pages with the name of their language in the title |
| Three or more folders such as `en/`, `ja/` and `pt-br/` | The names of the languages in the sidebar. A link to a page that is not translated leads to the English one |
| [A folder for each language](./languages.md), and `languages` in the config | A list to switch between them |

A text in Arabic, Hebrew or Persian runs from right to left by itself.

## Folders of other tools

These work without changing a file. Open yours to see what PancakeMD understands of it. To move a site for good, let [`pancakemd migrate`](./moving.md) rewrite it.

:::details[mdBook]
Title and folder from `book.toml`, order from `SUMMARY.md`, `{{#include file.rs:anchor}}`, `{{#rustdoc_include}}`, `{{#playground}}`, `{{#title}}`.
:::

:::details[GitBook]
Order from `SUMMARY.md`, `{% hint %}`, `{% tabs %}`, `{% embed %}`.
:::

:::details[MkDocs]
Title and `nav` from `mkdocs.yml`, `!!! note`, `??? note`, `=== "Tab"`, `/// note`, options of code blocks, `--8<-- "file.py:part"`, attributes such as `{ .md-button }`, `:material-check:`, `++ctrl+c++`, `<div class="grid cards" markdown>`.
:::

:::details[VitePress]
Title, folder and sidebar from its settings, `<<< @/file.ts#part{2}`, `<!--@include: ./part.md-->`, `::: tabs`. Scripts of Vue are left out.
:::

:::details[Jekyll]
`{{ site.name }}` with values from `_config.yml` and `_data/`, folder from `source`, order from `nav_order`, collections with `output: true`, `_posts`, `{: .note }` as an aside, `{:toc}`, `{% link %}`, `{% highlight %}`, `{% raw %}`.
:::

:::details[docsify]
Order from `_sidebar.md`, `!>` and `?>`, heading ids with `:id=`, links with `?id=`.
:::

:::details[Hugo]
`_index.md` as the page of a folder, `weight`, `linkTitle`, TOML frontmatter, pictures in `static/`, and the common shortcodes: `ref`, `figure`, `highlight`, `youtube`, notes and alerts, tabs and details.
:::

:::details[Zola]
Links such as `@/guide/setup.md`.
:::

:::details[Quarto, R Markdown and bookdown]
Title and order from `_quarto.yml`, cells such as ```` ```{r} ````, `::: {.callout-note}`, `::: {.panel-tabset}`, `@fig-name` and `@sec-name`, `^[footnotes]`, `{{< include >}}`, `knitr::include_graphics()`.
:::

:::details[Jupyter Book and Sphinx with MyST]
Title from `conf.py` or `myst.yml`, order from `_toc.yml`, `myst.yml` or `{toctree}`, blocks such as ```` ```{note} ````, `{figure}`, `{code-block}`, `{literalinclude}`, `{tab-set}`, `{grid}` and `{list-table}`, `(name)=`, `` {ref}`name` `` and other words in braces.
:::

:::details[DocFX and Microsoft Learn]
Order from `toc.yml`, `:::image:::`, `:::code:::`, `[!INCLUDE]`, `[!code-csharp]` with the marked part of a file, tabs, `<xref:…>` to a page or the reference of .NET. Of text for several versions, the newest is shown.
:::

:::details[Logseq]
`[[Page]]`, properties, tasks, `#+BEGIN_NOTE` and videos. Lists at the top become headings and text. Queries are left out.
:::

:::details[DocC of Swift]
A `.docc` folder, order from `## Topics`, `<doc:Page>`, pictures without the end of their name, `> Note:`.
:::

:::details[ExDoc of Elixir]
`> #### Title {: .warning}`. Of a link such as `` [text](`Enum.map/2`) `` the text stays.
:::

:::details[SolidStart]
`src/routes/`, and order from numbers such as `(1)guides/`.
:::

:::details[Docusaurus, Starlight, Nextra, Mintlify]
Title and order from `sidebars.js`, `astro.config.mjs`, `docs.json` or `mint.json`, text that a page imports from another `.mdx` file, `<Admonition>`, `<Callout>`, `<Note>`, `<TabItem>`, `<Step>`, `<Accordion>`, `<CardGroup>` and similar. A component of your own with the same name goes first.
:::

### What does not work

- **Tags that need the program or theme behind them**, such as `{% if %}` or a shortcode of your own. They stay as text, and what stands between two of them is shown.
- **Code in cells of Quarto and R Markdown** is not run, so what it draws is not on the page. The code is, also when the page hides it.
- **Blocks of Sphinx that read Python code**, such as `{autoclass}`, are left out.
- **Settings that are a program**, such as `sidebars.js`, are read and never run. When they compute a list, the folders give the order instead.
- **Components of a React project** in `components/` are not used. Where a page has one, you see what is inside it, or the picture or link in its attributes. To bring one back, [make it in `components/`](./components.md).

Pages that an order file leaves out are published, and are not in the sidebar. The option [`nav`](../reference/01-config.md) goes before such a file.

reStructuredText and AsciiDoc are not read. Convert them first, for example with [Pandoc](https://pandoc.org):

```sh
pandoc guide.rst -t gfm -o guide.md
```

## How PancakeMD decides

Open these when a page is missing, or has another title or address than you expect.

:::details[Which files are pages]
Files that end in `.md`, `.mdx`, `.markdown`, `.ipynb`, `.qmd`, `.Rmd` or `.livemd`, from the first of these places that exists:

1. `content/`
2. the folder in the settings of mdBook, MkDocs, VitePress or DocFX
3. `docs/`, `doc/`, `src/content/` or `website/docs/`
4. the one folder that has nearly all of them
5. the folder itself

When the README of a repository is mostly about pages outside `docs/`, all folders become pages. Without an `index.md` or `README.md`, the site opens at a page such as `home.md` or `introduction.md`, and otherwise at the first one.
:::

:::details[Which title a page gets]
The first heading, also when it is a `##` or has a line of `===` below it. When the frontmatter has another `title`, that one is for search engines. A `README.md` without any title has the name of the project.

When the largest headings are the versions of a changelog, or chapters below an introduction, they go one level down, and the title is the name of the file or project.
:::

:::details[Where links and pictures lead]
- Links that start at the root of another site, such as `/guide/setup` or `/wiki/Setup`, are looked up from the folders above the page.
- A link to a heading works when another tool would write its address with other dashes or capitals.
- A picture that is not at its address is looked up by the end of it, so `/img/map.png` finds `static/img/map.png`.
- A picture for dark pages, in a `<picture>` or with `#gh-dark-mode-only` or `#only-dark` behind its address, follows the theme of the site.
- The address of a page leaves out signs that mean something else there: `Why?.md` is at `/Why/`, and `C#.md` at `/C-sharp/`.
:::

:::details[What else is understood]
- Formulas between `$` work without the [`math`](../components/math.md) option, when the folder is not `content/`.
- Emoji codes such as `:rocket:` are emoji.
- TOML between `+++` lines is read as [frontmatter](../reference/02-frontmatter.md). `sidebar_label`, `sidebar_position` and `nav_order` work as `sidebarLabel` and `order`.
- Files in UTF-16 or in the old encoding of Windows are read as such.
:::
