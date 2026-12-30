---
title: Fields
description: A list of fields with their type, whether they are required, and a default.
---

:::fields
- `level` number, required: How bright the lamp shines, from `0` to `100`.
- `fade` number, default `300`: Time the change takes, in milliseconds.
- `scene` string or null: Name of a [scene](../glossary/scene.md) to use instead of a level.
- `driver` object: How to reach the lamp.
  - `host` string, required: Address of the lamp.
  - `port` number, default `8080`: Port on that address.
  - `tls` object: Safe connection.
    - `cert` string: Path of the certificate.
:::

## Options

A title above the list, and a prefix for the links to each field:

:::fields[Fields of a scene]{prefix=scene}
- `level` number, required: Also a `level`, with a link of its own.
- `mode` "warm" or "cold", default `"warm"`: One of two words.
- `colour` string, deprecated: Use `mode`.
:::

## Short form

With `=` for the default and a dash before the text:

:::fields{prefix=short}
- `port` number = 8080 — Port the server listens on.
- `host` string = "localhost" — Address the server listens on. Use `0.0.0.0` for every network.
- `token` string required — Secret from the [account page](../blocks/index.md).
- `schedule` object — When lamps turn on.
  - `at` string required — A time, or `sunset`.
  - `offset` string = 0m — Added to the time.
- `legacy_mode` boolean = false deprecated — Has no effect since 2.0.
:::

## Awkward cases

Fields without a type or a text, very long names and types, and texts with more than one paragraph:

:::fields
- `quiet`
- `verbose` boolean
- `a_very_long_name_that_somebody_once_generated_from_a_database_column_and_never_changed` array of (string or number or object or null), required: Long enough to wrap.
- `ratio` number, default `1:2`: A colon: in the default, and in the text.
- `<T>` map of (string, `Lamp<T>`): Signs that mean something in HTML & Markdown.
- `notes` string: The first paragraph.

  The second one, with a list:

  - one
  - two

  ```ts
  const notes = "code in a field";
  ```
:::

Inside another block:

:::details[Fields that few need]
:::fields{prefix=rare}
- `debug` boolean, default `false`: Prints every message.
:::
:::

:::fields{prefix=awkward-}
- `only_a_name`
- `union` "on" | "off" | number = "on" — A type with quotes and bars.
- `a_name_that_is_far_too_long_for_a_phone_screen_but_exists` Record<string, Array<{ id: number }>> — Long type.
- plain — A name without backticks.
- `rich` list — Text before.

  ```toml
  rich = ["a", "b"]
  ```
:::
