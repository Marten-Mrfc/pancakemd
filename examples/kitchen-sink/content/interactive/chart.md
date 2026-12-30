---
title: Chart
description: A table drawn as bars or lines, with the numbers one click away.
---

:::chart[Power by lamp]
| Lamp | Power |
|---|---|
| Desk lamp | 4 W |
| Wall lamp | 7.5 W |
| Garden lamp with a long name | 12 W |
| Night light | 0.4 W |
:::

## Options

`type=line` suits values over time. Every column after the first is a series.

:::chart[Lamps turned on per month]{type=line}
| Month | Kitchen | Garden | Hall |
|---|---|---|---|
| Jan | 1,240 | 180 | 610 |
| Feb | 1,180 | 210 | 640 |
| Mar | 990 | 340 | 600 |
| Apr | 820 | 520 | 580 |
| May | 760 | 790 | 590 |
| Jun | 640 | 960 | 540 |
| Jul | 610 | 1,010 | 480 |
| Aug | 700 | 930 | 500 |
:::

:::chart[Before and after]
| Task | Before | After |
|---|---|---|
| Start | 820 ms | 240 ms |
| Change a level | 95 ms | 12 ms |
| Load the app | 1,400 ms | 610 ms |
:::

## Awkward cases

One series as a line, a missing value, values far from zero, and values below zero:

:::chart[Colour temperature]{type=line}
| Time | Kelvin |
|---|---|
| 06:00 | 2,700 K |
| 09:00 | 3,400 K |
| 12:00 | 4,000 K |
| 15:00 | 3,900 K |
| 18:00 | 3,000 K |
| 21:00 | 2,700 K |
:::

:::chart[A gap]{type=line}
| Day | Level |
|---|---|
| Monday | 40% |
| Tuesday | 60% |
| Wednesday | |
| Thursday | 80% |
| Friday | 30% |
:::

:::chart
| Change | Watts |
|---|---|
| New bulb | -6 |
| Longer fade | 1.5 |
| Night mode | -2 |
:::
