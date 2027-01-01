---
title: Error codes
---

:::errors
## Lamps

### `E1042` The lamp does not answer

It has no power, or it is too far away from the other lamps.

Hold its button for five seconds, and look for it again:

```sh
lantern scan
```

### `E1043` The lamp has an old version

Lantern needs version 2 of its software. Keep the lamp on, and update it:

```sh
lantern update porch
```

### `E1051` Two lamps have the same name

Give one of them another name with `lantern rename`.

## Settings

### `E2001` The file lantern.yml cannot be read

There is a mistake in the file. The message says in which line. Most of the time a space is missing after a colon.

### `E2002` The time is not a time

Write hours and minutes, such as `"23:00"`, with quotes around them.

### `E2003` There is no group with this name

Groups are made in the app. `lantern groups` shows what they are called.
:::

## Awkward cases

Long codes, two without a filter, and a code that is also a word:

:::errors
### `LANTERN_CONNECTION_REFUSED_BY_BRIDGE` The bridge said no

Press its button first.

### `timeout` No answer in time

Try again.

- With a list
- And another item

| And | a table |
|---|---|
| with | rows |
:::
