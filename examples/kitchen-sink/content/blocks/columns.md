---
title: Columns
description: Two to four texts next to each other, or below each other when there is no room.
---

:::columns
**Local.** Lantern talks to your lamps over your own network. Nothing leaves the house.

---

**Remote.** With an account you reach the same lamps from anywhere.
:::

## Options

### Written out

:::::columns
::::column
```toml
port = 8080
```
::::
::::column
:::tip
Any free port works.
:::
::::
:::::

### Four

:::columns
One

---

Two

---

Three

---

Four
:::

## Awkward cases

### One column

:::columns
Just a text.
:::

### A wide table in a column

:::columns
| Region | January | February | March | April | May | June |
|---|---|---|---|---|---|---|
| eu-west | 1,204 | 1,190 | 1,310 | 1,280 | 1,150 | 1,090 |

---

Text next to it.
:::
