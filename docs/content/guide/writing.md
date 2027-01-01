---
title: Writing
description: Plain Markdown, and the few things PancakeMD adds to it.
seoTitle: "Markdown syntax you can use | PancakeMD"
seoDescription: "The Markdown that works in PancakeMD: headings, links, tables and the small additions, such as blocks that start with three colons."
keywords: [markdown, syntax, directive, mdx, callout, html, footnote, heading id]
---

A page is a Markdown file that ends in `.md` or `.mdx`. There is no difference between the two. If you can write a README on GitHub, you can write a page.

````md title="content/guide/install.md"
---
title: Install
description: Get the program on your computer.
---

You need **50 MB** of disk space. Read [what changed](../changelog.md) first.

## Download

```sh
brew install lantern
```

:::warning
Close the old version before you start.
:::
````

Three things in this page are more than Markdown: the lines between `---`, the link to a file, and the block with colons.

## The top of a page

Settings of a page go between two lines with `---`. All of them are optional. The title stands above the page, so start your own headings at `##`.

With `title` and `description` you are ready in most cases. The [other fields](../reference/02-frontmatter.md) are about the sidebar, search, sharing and posts.

## Links

Link to the file of a page, as you would on GitHub. PancakeMD turns it into the address of the page.

```md
[Install](./install.md) or [one section of it](./install.md#download)
```

Such a link works in your editor, on GitHub and on the site. [`pancakemd check`](./checking.md) tells you when one breaks.

Two things come by themselves:

- A web address or email address in the text becomes a link. Put it in backticks to keep it as text.
- Pointing at a link to another page shows a card with its title and first lines, such as [this one](../reference/01-config.md#features).

:::details[Turn the cards off]
Put `data-peek="false"` on an element around links that should not have one. To turn them off everywhere, put an empty file `peek.client.ts` in `components/`.
:::

## Blocks with colons

A [directive](../glossary/directive.md) adds something that Markdown does not have. It has three forms:

| Form | Example | For |
|---|---|---|
| In a line | `:kbd[Ctrl+S]` | Keys, commands, values |
| Around text | `:::tip` … `:::` | Asides, steps, charts |
| On a line of its own | `::pages{from=../reference}` | Something without text inside |

Text between `[ ]` is the title or label. Options go between `{ }`.

::::demo
:::details[Why a file and not a database?]{open}
Files can be reviewed, moved and searched with tools you already have.
:::
::::

### One inside another

Give the outer block more colons than the inner one. Otherwise the first `:::` closes the outer block.

```md
::::details[More]
:::note
Four colons outside, three inside.
:::
::::
```

## Blocks with tags

Some components are easier to write as tags. They need no import.

```md
<Tabs>
<Tab label="macOS">Drag the app to Applications.</Tab>
<Tab label="Windows">Run the installer.</Tab>
</Tabs>
```

Markdown works inside a tag. For more than one line of text, leave an empty line after the opening tag and before the closing one.

An option is text (`label="macOS"`) or a plain value between braces: `{400}`, `{true}`, `{["a", "b"]}` or an element, such as `title={<>Press <kbd>F2</kbd></>}`. Calculations do not work there.

Both forms make the same components. The [list of components](../components/index.md) shows which is the easiest for each.

## Small additions

::::tabs
:::tab[Definitions]
A colon and a space before the meaning, on the line below the word:

```md
Dimmer
: Makes a lamp less bright.
```

Dimmer
: Makes a lamp less bright.

:::
:::tab[Footnotes]
```md
It works without internet.[^1]

[^1]: Except for updates.
```

The note stands at the end of the page, with a link back.

:::
:::tab[Highlight]
```md
Only the ==first match== counts.
```

Only the ==first match== counts.

:::
:::tab[Task list]
```md
- [x] Write the page
- [ ] Ask somebody to read it
```

- [x] Write the page
- [ ] Ask somebody to read it

:::
:::tab[Alert from GitHub]
```md
> [!NOTE]
> This form works on GitHub too.
```

> [!NOTE]
> This form works on GitHub too.

:::
::::

## Quotes and dashes

Type plain quotes, dots and hyphens. Readers get printed ones, in the style of the [language](./languages.md) of the site:

:::demo
"Curly quotes", a real ellipsis... and a dash -- like this one.
:::

Code, and options such as --force, stay as you typed them. Write `\"` for one straight quote, or set `typography: false` in the [config](../reference/01-config.md#features) to switch it off.

## Addresses of headings

A heading gets its address from its text: `## First steps` is `#first-steps`. To keep old links working when you change the text, fix the address with `## First steps {#begin}`. A click on the sign beside a heading copies the link.

## HTML

Plain HTML works, and Markdown inside it stays Markdown:

```md
<div class="price-list">
**Monthly** €5, see [all plans](./plans.md).
</div>
```

That goes for elements that hold text or blocks, such as `<div>`, `<section>`, `<details>` and `<p>`. A `<table>`, `<pre>` or `<script>` stays as you wrote it. React's `className` and `style={{ color: "red" }}` are changed to HTML.

## Change a text in the browser

You read your page in `pancakemd dev` and see a typing error. Hold :kbd[Alt] and click the text. You edit its Markdown right there, and it is saved in your file. **Write on the page** in the menu in the corner does the same without a key.

It works for paragraphs, headings, list items, table rows and code blocks of the page itself. For a text that a component makes, choose "Open in your editor" in the same menu. Readers never see any of this: it is only in `dev`, and only on the computer that runs it.

A picture goes in the same way. While you edit, paste a screenshot or drop a file. It is saved in `content/images/`, or in `images/` beside the page when that folder does not exist. The link to it appears in your text, with the cursor where you describe what the picture shows.

And a page that you did not write yet? Link to it as if it were there, and click the link. The page that says "not found" has a button that makes the file, with the text of your link as its title.

## Next

- [Images and files](./images.md): captions, sizes and dark versions
- [Write it once](./reuse.md): values and text that several pages share
- [Code blocks](../components/code-blocks.md): marks, diffs and code from a real file
- [Standards](../reference/05-standards.md#writing): where PancakeMD differs from CommonMark and GitHub
