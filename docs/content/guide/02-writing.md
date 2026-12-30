---
title: Writing
description: Markdown, and the small additions PancakeMD makes to it.
seoTitle: "Markdown syntax you can use | PancakeMD"
seoDescription: "The Markdown that works in PancakeMD: headings, links, tables and the small additions, such as blocks that start with three colons."
---

Pages are Markdown files that end in `.md` or `.mdx`. There is no difference between the two.

## Frontmatter

Settings for a page go between `---` lines at the top. All of them are optional.

```md
---
title: Install
description: Get the program on your computer.
---
```

The title is shown above the page, so start your own headings at `##`. See [all fields](../reference/02-frontmatter.md).

## Directives

A directive adds something that Markdown does not have. There are three forms:

| Form | Example | For |
|---|---|---|
| Inside a line | `:kbd[Ctrl+S]` | keys, commands, values |
| Around blocks | `:::tip` … `:::` | asides, collapsibles |
| On its own line | `::name{option=value}` | components without content |

Text between `[ ]` is the label. Options go between `{ }`.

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

## Component tags

Some components are easier to write as tags. They need no import.

```md
<Tabs>
<Tab label="macOS">Drag the app to Applications.</Tab>
<Tab label="Windows">Run the installer.</Tab>
</Tabs>
```

Markdown works inside a tag. For more than one line of text, leave an empty line after the opening tag and before the closing one.

Options are text (`label="macOS"`), or a value between braces: `{400}`, `{true}`, `{["a", "b"]}` or an element. Calculations do not work there.

```md
<Card title={<>Press <kbd>F2</kbd></>} icon={<Lamp color="green" />} />
```

## HTML

Plain HTML works too, and Markdown inside it stays Markdown:

```md
<div class="price-list">
**Monthly** €5, see [all plans](./plans.md).
</div>
```

This is so in elements that hold text or blocks, such as `<div>`, `<section>`, `<details>`, `<summary>` and `<p>`. A `<table>`, `<pre>` or `<script>` stays as you wrote it. React's `className` and `style={{ color: "red" }}` are changed to HTML.

## Variables

Put values that appear on many pages in `variables.yml`:

```yaml title="variables.yml"
version: "2.4.0"
repo: "https://example.com/acme/lantern"
```

Use them anywhere in the text, also in the address of a link:

```md
Version :var[version] is on [the project page](:var[repo]).
```

Put numbers with a trailing zero in quotes. Without them, `1.20` turns into `1.2`.

## Links

Link to a page by its file, as you would on GitHub. PancakeMD turns it into the address of the page.

```md
[Install](./install.md) or [one section of it](./install.md#requirements)
```

Links like this keep working in your editor, on GitHub and on the site.

As on GitHub, a web address or an email address that stands in the text becomes a link by itself. Put it in backticks to keep it as text.

Hovering over such a link shows a card with the title and the start of what it leads to, such as [the options of the config](../reference/01-config.md#features). Put `data-peek="false"` on an element around links that should not do that. To turn it off everywhere, put an empty `peek.client.ts` in your `components` folder.

## Text from another file

```md
::include{file="./_shared/setup.md"}
```

The path starts at the page, or at your content folder when it begins with `/`. It may lead out of the content folder, but not out of the repository. Files that start with `_` are not pages of their own. A `CHANGELOG.md` comes out as a [list of releases](../components/changelog.md#use-your-changelogmd).

## Definition lists

Put a colon and a space before the meaning, on the line below the word:

:::demo
Dimmer
: Makes a lamp less bright.

Scene
: The state of several lamps, saved under one name.
:::

## Quotes and dashes

Type plain quotes, dots and hyphens:

:::demo
"Curly quotes", a real ellipsis... and a dash -- like this one.
:::

The quotation marks are those of the [language](../reference/01-config.md) of the site.

Code, commands and options such as --force stay as you typed them. Write `\"` for one straight quote, or set `typography: false` to switch it off for the whole site.

## Highlighted text

:::demo
Only the ==first match== counts.
:::
