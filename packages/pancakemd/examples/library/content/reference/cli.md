---
title: Command line
description: The kettle command, for migrations and failed jobs.
icon: terminal
---

::options{from="./kettle.txt"}

:::caution
`clear` cannot be undone. Run `kettle list` first.
:::

```console title="Terminal"
$ npx kettle list
queue    waiting  active  failed
mail          12       1       0
resize         0       4       2
$ npx kettle retry --all resize
2 jobs are back in resize
```
