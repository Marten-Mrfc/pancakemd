---
title: Chart
description: A Markdown table, drawn as bars or lines.
seoTitle: "Charts from a Markdown table | PancakeMD"
seoDescription: "Draw a bar or line chart from a normal Markdown table. Change a number in the table, and the chart follows."
keywords: [graph, bar chart, line chart, plot, data, statistics, visualisation]
---

::::demo
:::chart[Diameter of the inner planets]
| Planet | Diameter |
|---|---|
| Mercury | 4,879 km |
| Venus | 12,104 km |
| Earth | 12,756 km |
| Mars | 6,792 km |
:::
::::

Change a number in the table, and the chart follows. The first column names the rows. Every other column becomes a series with its own colour, and its own dashes or stripes. Numbers may have a unit, a currency and thousands separators.

## When to use it

A chart shows how large a difference is. For two or three values, a sentence is clearer.

| Your case | Use |
|---|---|
| Which one is larger, and how much | Bars, as above |
| How something changes over time | [Lines](#lines) |
| Exact values to look up | [Table](./tables.md) |
| How parts work together | [Diagram](./diagrams.md) |

## Lines

`type=line` is for values over time. Point at it, tap it or press the arrow keys to read the values of one moment.

:::chart[Hours of daylight in the middle of each month]{type=line}
| Month | Amsterdam | Equator |
|---|---|---|
| Jan | 8.2 | 12.1 |
| Feb | 9.8 | 12.1 |
| Mar | 11.7 | 12.1 |
| Apr | 13.8 | 12.1 |
| May | 15.7 | 12.1 |
| Jun | 16.8 | 12.1 |
| Jul | 16.3 | 12.1 |
| Aug | 14.7 | 12.1 |
| Sep | 12.6 | 12.1 |
| Oct | 10.5 | 12.1 |
| Nov | 8.7 | 12.1 |
| Dec | 7.7 | 12.1 |
:::

An empty cell leaves a gap in the line. The points stand at equal distances, so keep the time between them the same.

## Colours

The eight colours were chosen so that neighbours can be told apart with every kind of colour vision, and each has a contrast of at least 3 to 1 with what is behind it. The dashes and stripes help readers who see no colour, and on paper. To use your own, set `--pc-chart-1` to `--pc-chart-8` on `.pc-chart`.

## For every reader

The chart is drawn during the build, so it also shows without scripts and on paper. The table stays below it for readers who want the numbers, and the Markdown copy has the table. With lines, the arrow keys go from moment to moment.


## Change its looks

The looks are in `Chart.css`. `npx pancakemd eject Chart` starts a stylesheet of your own.
