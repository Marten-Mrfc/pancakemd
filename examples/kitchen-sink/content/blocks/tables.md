---
title: Tables
description: Sorting, a caption, a fixed header and marks for a comparison.
---

:::table[Power use per lamp]{sortable}
| Lamp | Watt | Hours | Added |
|---|---:|---:|---|
| Porch | 9 | 1,204 | 2026-03-01 |
| Kitchen | 12.5 | 310 | 2025-11-20 |
| Hall | 4 | 2,890 | 2026-01-15 |
:::

## Options

### Comparison

`yes`, `no` and `partly` become marks with a name for screen readers. The first column stays in view.

:::table{compare}
| Feature | Free | Home | Business | Enterprise |
|---|---|---|---|---|
| Schedules | yes | yes | yes | yes |
| Remote access | no | yes | yes | yes |
| Single sign-on | no | no | partly | yes |
| Lamps | 5 | 50 | 500 | no limit |
:::

### Fixed header

:::table{height=180}
| Code | Meaning |
|---|---|
| 1 | The config has an error |
| 2 | The port is in use |
| 3 | No lamp answered |
| 4 | The token has expired |
| 5 | The disk is full |
| 6 | The clock is wrong |
| 7 | Something else |
:::

## Awkward cases

### Everything at once

:::table[A caption with **bold** text]{sortable compare height=200}
| Name | [Link](./index.md) | :kbd[A] |
|---|---|---|
| b | yes | 10 % |
| a | no | 9 % |
| | partly | |
:::
