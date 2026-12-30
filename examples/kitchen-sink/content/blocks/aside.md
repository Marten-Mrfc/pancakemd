---
title: Aside
description: A box beside the main text for tips, warnings and other remarks.
---

:::tip
Lantern reloads its config when the file changes, so you do not have to restart it.
:::

:::warning[Back up first]
The upgrade rewrites `lantern.toml` in place.
:::

## Every variant

:::info
General information to have before continuing.
:::

:::note
A side remark that does not change the main flow.
:::

:::tip
A shortcut, or a better way to do the same thing.
:::

:::success
What a correct result looks like.
:::

:::warning
Something that goes wrong when you are not careful.
:::

:::caution
Slow down here and check your input.
:::

:::danger
This deletes data and cannot be undone.
:::

:::example
A lamp named `porch` turns on at sunset.
:::

:::experimental
Behaviour that may still change.
:::

:::deprecated
Still works, but has a replacement.
:::

:::bug
A known problem and its workaround.
:::

:::performance
Something that gets slow with thousands of lamps.
:::

## Options

### Collapsible

:::info[What changed since 2.3]{collapsible}
The scheduler runs in its own thread. Add `{open}` to start expanded.
:::

### Your own icon and tone

:::note[Sunset is not the same everywhere]{icon=sunset tone=special}
`icon` takes any name from the icon set, `icon=false` leaves it out. `tone` takes `info`, `tip`, `success`, `warning`, `danger`, `note` or `special`.
:::

## Awkward cases

### Formatted title

:::warning[Use **bold** and `code` with care]
The title has formatting in it.
:::

### Very long title

:::note[A title that is much longer than anyone should write but that will turn up sooner or later in a real project, so it has to wrap]
Short body.
:::

### Long word without spaces

:::danger
Set `LANTERN_EXPERIMENTAL_DISTRIBUTED_SCHEDULER_MAXIMUM_CONCURRENT_CONNECTIONS_PER_REGION_OVERRIDE` to 4.
:::

### No body

:::info[Only a title]
:::

### Rich content

:::example[List, code and table]
1. Install it.
2. Start it:

   ```sh
   lantern start --config ./lantern.toml
   ```

| Option | Default |
|---|---|
| `port` | 8080 |
| `host` | localhost |
:::

### Only a code block

:::example
```toml
port = 8080
```
:::

### Nested

:::::note[Outside]
Text before.

::::tip[Middle]
:::danger[Inside]
Three levels deep.
:::
::::

Text after.
:::::
