---
title: Replay
description: A terminal block that plays back as it happened.
---

:::replay[Add a lamp]{#add}
```console
$ lantern add porch \
    --level 60
Searching for lamps…
Found 1 lamp at 192.168.1.20
Added porch

$ lantern status
porch   on   60%
garden  off
```
:::

## Options

`speed=2` plays twice as fast, and `autoplay=false` waits for a click.

:::replay{speed=2 autoplay=false}
```console title="Terminal"
$ lantern set porch 20 --fade 400 --a-long-option-to-show-that-the-command-scrolls-on-a-phone
ok
```
:::
