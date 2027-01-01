---
title: Fields
description: Options or parameters, each with its type, default and explanation. Written by you, or read from your code.
seoTitle: "Option lists from TypeScript types | PancakeMD"
seoDescription: "Document options and parameters with their type and default. Write the list in Markdown, or have it read from a TypeScript type or JSON schema."
keywords: [options, parameters, props, api, schema, typescript, kotlin, java, cli, help, reference]
---

::::demo
:::fields
- `to` array of strings, required: Addresses to send the message to.
- `priority` string, default `normal`: One of `low`, `normal` and `high`.
- `retry` object: What to do when the mail server does not answer.
  - `times` number, default `3`: How often to try again.
  - `wait` number, required: Seconds between two attempts.
:::
::::

Every field has a link of its own, so you can send somebody to one option. Fields inside another one start folded.

## When to use it

| Your case | Use |
|---|---|
| Every option needs a sentence or more | Fields. A table gets narrow columns then, above all on a phone |
| Short values to compare | [Table](./tables.md) |
| The options exist in code | [`::options`](#from-your-code), so that the page cannot go out of date |
| A whole REST API | [Its OpenAPI file](../guide/api.md) |

## How to write it

Each item starts with the name in backticks. The type follows, then marks such as `required`, `deprecated` or a default, and the text after a colon. Only the name is needed. A shorter form does the same: `` - `port` number = 8080 — Port on that address ``. Indent an item to put it inside the field above.

Select the name of a field to get its link. With two lists on one page, give one a prefix, such as `:::fields{prefix=reply}`, so that the links stay the same when you add a field to the other. The label in `:::fields[Fields of a reply]` becomes a title, and `anchors=false` leaves the links out.

## From your code

`::options` makes the same list from a TypeScript type. The comments become the explanations:

```ts title="src/backup.ts"
export interface BackupConfig {
	/** Folder to copy. */
	folder: string;
	/**
	 * Days to keep a backup.
	 * @default 30
	 */
	keep?: number;
}
```

```md
::options{from="../src/backup.ts#BackupConfig"}
```

The path starts at the page, or at your content folder when it begins with `/`. It works with `.ts`, with a JSON schema in `.json` or `.yaml`, and with the files below. While `pancakemd dev` runs, a change in the file shows at once. The [config page](../reference/01-config.md) of these docs is made this way.

A config file with comments works too. The comment above or beside a value becomes its text, and the value its default:

```yaml title="server.example.yml"
# Port of the web page.
port: 8080

# Where visits are stored.
database:
  host: localhost # Name or address.
  #password: change-me
```

```md
::options{from="../server.example.yml"}
```

An option that is turned off, such as `#password: change-me`, is in the list as well when there is no space after the `#`. Files in `.yml`, `.yaml` and `.toml` are read this way, and `#database` after the path shows one section.

### From Kotlin and Java

The options are the constructor parameters of a Kotlin class, the components of a Java record, or the fields of a Java class:

```kotlin title="ShopConfig.kt"
data class ShopConfig(
	/** Currency of all prices, such as `EUR`. */
	val currency: String,
	val maxItems: Int = 99,
)
```

```md
::options{from="../src/ShopConfig.kt#ShopConfig"}
```

Texts come from KDoc and Javadoc, also from `@param` and `@property` in the comment of the class, and from annotations such as `@Help`, `@Comment` and `@Schema(description = "…")`. A name in `@SerialName`, `@JsonProperty` or `@SerializedName` replaces the name in the code. An enum shows its values, and a sealed class the classes to choose from.

### From a command

Save what your program prints for `--help` in a `.txt` file, and show it as lists with links:

```sh
lantern --help > docs/lantern.txt
```

```md
::options{from="../lantern.txt"}
```

You get the usage, the commands and the options, with their values, defaults and choices. Run the first command in your build to keep the page up to date. PancakeMD knows the layouts of clap, Cobra, argparse, Commander and GNU programs. `#options` after the path shows one section, and `only="port, config"` some options.

| Attribute | What it does |
|---|---|
| `from` | The file, and after `#` the name of the type or section. A file with one type needs no name |
| `only` | Shows these fields in this order, such as `only="keep, folder"` |
| `prefix` | Goes before the link of each field |

`@default` and `@deprecated` in a comment become marks, and a field with `@internal` is left out. Types are read from that one file: a type that is imported shows as its name.

## One endpoint

`::endpoint` shows the method and address of an API call:

:::demo
::endpoint[GET /orders/{id}]{server="https://shop.example.com"}
:::

For a whole API, [use its OpenAPI file](../guide/api.md).


## Change its looks

The looks are in `Field.css`. `npx pancakemd eject Field` starts a stylesheet of your own.
