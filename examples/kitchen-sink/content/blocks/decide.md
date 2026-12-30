---
title: Decision table
description: The reader answers, and the table shows what fits.
---

:::decide[Which plan do you need?]
| Lamps | Away from home | Take |
|---|---|---|
| up to 10 | no | Free |
| up to 10 | yes | Home |
| 11 to 50 | - | Home |
| more | - | Business |
:::

## Awkward cases

### Formatting, several answers and a gap

:::decide
| `power` | Any [link](./index.md) | Room | Take |
|---|---|---|---|
| 1,000 W, 2,000 W | yes | kitchen | **Heavy** switch with a name that is long enough to wrap |
| 1,000 W | no | | :badge[New] Light switch |
| - | - | hall | `none` |
:::

### Only advice is left open

:::decide[One question]
| System | Take |
|---|---|
| Windows | The installer |
| Linux | The archive |
:::
