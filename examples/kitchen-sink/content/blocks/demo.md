---
title: Demo
description: A piece of a page with its own Markdown below it.
---

::::demo
:::tip[Water first]
Fill the kettle before you switch it on.
:::
::::

## Awkward cases

### Only text

:::demo
Press :kbd[Ctrl+K] to **search**, or read [about details](./details.md).
:::

### A long line

:::demo
The lamp fades to the level of the next scene, and when two scenes start at the same moment the one with the lower number wins, whatever the order in the list was.
:::

### Code inside

:::demo
```js title="lamp.js"
lamp.on();
```

- `lamp.on()` waits until the lamp answers
:::

### Inside a list

1. Write the warning.

   ::::demo
   :::warning
   The lamp gets hot.
   :::
   ::::

2. Read it again.
