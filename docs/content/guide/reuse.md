---
title: Write it once
description: Values, text, code and lists that stand in one place and show on many pages.
seoTitle: "Reuse content in Markdown: variables and includes | PancakeMD"
seoDescription: "Keep a version number, a paragraph or a code example in one place and show it on many pages, with variables, includes and code from real files."
keywords: [variables, include, snippet, partial, single source, reuse, transclusion, data]
searches: [include file, variables]
---

A fact that stands on five pages is wrong on four of them one day. Keep it in one place, and let the pages take it from there.

| You repeat | Keep it in | Show it with |
|---|---|---|
| [A value](#values), such as a version or an address | `variables.yml` | `:var[version]` |
| [A piece of text](#text) | A Markdown file | `::include{file="./_setup.md"}` |
| [Code](#code) | Your real code | A code block with `file=` |
| [Options or parameters](#options) | Your types, schema or `--help` | `::options{from=…}` |
| [Links to all pages of a folder](#lists-of-pages) | Nowhere, they are the files | `::pages` |
| [Rows of data](#data), such as prices or people | A file in `content/data/` | A component of your own |
| What a word means | The [glossary](../components/glossary.md) | Nothing, it goes by itself |

## Values

Put them in `variables.yml`, next to `package.json`:

```yaml title="variables.yml"
version: "2.4.0"
repo: "https://example.com/acme/lantern"
```

Use them anywhere in the text, also in the address of a link:

```md
Version :var[version] is on [the project page](:var[repo]).
```

Put numbers that end in a zero in quotes. Without them, `1.20` turns into `1.2`.

`pancakemd check` tells you about a name that does not exist, and about a value that no page uses.

### Values from your code

A version or a port stands in your code already. Take it from there, and the docs follow by themselves:

```yaml title="variables.yml"
version: { from: ../package.json#version }
port: { from: ../src/server.ts, match: "PORT = (\\d+)" }
```

The path starts at this file, and stays inside the repository. From JSON, YAML and TOML you name the value after the `#`. From any other file, `match` is a [regular expression](https://developer.mozilla.org/docs/Web/JavaScript/Guide/Regular_expressions), and the part between its brackets is the value.

While `pancakemd dev` runs, a change in the code shows at once. An older [version](./versions.md) of the docs gets the value of its own time. When the value is gone, the build stops and says so.

## Text

```md
::include{file="./_shared/setup.md"}
```

The path starts at the page, or at the content folder when it begins with `/`. It may lead out of the content folder, but not out of the repository.

A file or folder that starts with `_` is not a page of its own, so that is a good name for a shared piece. Take one part of a page with `section`:

```md
::include{file=./install.md section="Requirements"}
```

A `CHANGELOG.md` comes out as a [list of releases](../components/changelog.md#use-your-changelogmd).

## Code

Code that you copy into a page is never tested again. Take it from a file that your tests run:

````md
```ts file="../../examples/cart.ts#discount"
```
````

`#discount` is a part of that file, between two comments with `#region discount` and `#endregion`. `#L4-L9` takes lines. The build stops when the file or the part is gone. More under [code from files](../components/tested-code.md#code-from-files).

## Options

`::options` reads the names, types, defaults and comments from your code, and makes a list of them:

```md
::options{from="../src/backup.ts#BackupConfig"}
```

It knows TypeScript, Kotlin, Java, JSON schema, config files with comments, and what a program prints for `--help`. See [fields](../components/fields.md#from-your-code). The [config page](../reference/01-config.md) and the [commands](../reference/03-commands.md) of this site are made this way.

## Lists of pages

`::pages` lists the pages of a folder, with the title and description that each page gives itself:

:::demo
::pages{from=../examples/index.md}
:::

`::page{to=./install.md}` makes a card for one page. Both are explained under [cards](../components/cards.md#the-pages-of-a-folder).

## Data

Lists that are not text, such as prices or team members, go in `content/data/` as `.yml` or `.json`. Every component gets them by file name:

```yaml title="content/data/prices.yml"
- name: Basic
  price: 5
- name: Studio
  price: 12
```

```tsx title="components/Prices.tsx"
import type { ComponentProps, RenderContext } from "pancakemd";

export default function Prices(props: ComponentProps, { data }: RenderContext) {
	const prices = data.prices as { name: string; price: number }[];
	return <ul>{prices.map((plan) => <li>{plan.name}: €{plan.price}</li>)}</ul>;
}
```

Write `<Prices />` where the list should be. Open pages change when you save the file. The [team handbook](../examples/handbook.md) has such a component, with its styles.

The data files are published with the site, so keep out what readers may not see.

## When not to

Repeat a sentence when a reader needs it in two places. People arrive from a search and read one page, so "stop the server first" belongs on every page where it matters. Share what can go out of date, not every sentence that looks the same.
