---
title: Glossary
description: Definitions of your terms, shown where the words are used and together on one page.
seoTitle: "Glossary with definitions on hover | PancakeMD"
seoDescription: "Define your terms once, and readers see the meaning where a word is used. All terms also stand together on one page."
---

Every page starts with frontmatter. Blocks such as an aside are written as a directive.

PancakeMD marks the first use of each term on a page. Hover over a dotted word, reach it with Tab, or tap it on a phone.

## Add a term

Most terms need a line or two. List them in the frontmatter of `content/glossary/index.md`, the page that shows them all:

```md title="content/glossary/index.md"
---
title: Glossary
terms:
  Slug: The last part of the address of a page.
  Frontmatter:
    description: The block of settings at the top of a page.
    aliases: [front matter]
---

<Glossary />
```

Such a term has no page of its own. Its card and the search lead to its place in the glossary. A term takes `description`, `aliases`, `link` and `mark`.

A term with a longer explanation is a page in `content/glossary/`:

```md title="content/glossary/directive.md"
---
title: Directive
description: A block or a word with a name, written with colons, such as `:::tip`.
aliases: [block directive]
---

A longer explanation, for readers who open the page of the term.
```

The card of this term shows the `description`. Without one it shows the first paragraph.

| Field | What it does |
|---|---|
| `aliases` | Other ways to write the term. Plurals are found without one |
| `link` | A page to read more, instead of the page of the term |
| `mark` | `mark: false` keeps the term unmarked, for a word that also has an ordinary meaning |

## Mark a term yourself

Mark a word with `:term` where PancakeMD does not, or to mark it a second time:

```md
A :term[directive] can also stand in a line of text.
```

When the words in your sentence are different, name the term with `as`:

```md
Open :term[the part between the dashes]{as=frontmatter}.
```

## List all terms

Put `<Glossary />` on a page. It sorts the terms by letter, has a filter, and names the pages that use each term. [The glossary of this site](../glossary/index.md) is an example.

## What is marked

- The first use on each page, also in the plural. Later uses stay plain.
- Only running text: no headings, links, tables or code, and no text in tabs or other blocks that start closed.
- Names of up to three letters, and names with a capital further on such as `OpenAPI`, only with the same capitals.

Turn it off for one page with `autoTerms: false` in its frontmatter, or for the whole site:

```ts title="pancakemd.config.ts"
export default { autoTerms: false };
```
