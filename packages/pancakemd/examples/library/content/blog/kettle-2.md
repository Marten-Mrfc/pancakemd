---
title: Kettle 2.0
description: push is now add, and Node 22 is the oldest version that works.
date: 2026-11-18
authors: [ines]
tags: [release]
---

The second major version is small on purpose. It removes two things that caused more questions than they solved.

<!-- truncate -->

## `push` is now `add`

Every other method already read as something you do to a queue. `push` suggested that jobs run in the order you give them, and with retries they don't.

:::code-group[From 1 to 2]{morph}
```ts title="Kettle 1"
import { resize } from "./jobs";

await resize.push({ path, width: 1200 });
```

```ts title="Kettle 2"
import { resize } from "./jobs";

await resize.add({ path, width: 1200 });
```
:::

`kettle migrate` changes nothing in the table for this version, so you can go back.

## Node 22

Node 20 no longer gets security fixes. The [changelog](../changelog.md) has the full list.
