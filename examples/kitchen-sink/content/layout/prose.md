---
title: Prose
description: Everything plain Markdown can do, without a single component.
---

A paragraph with **bold**, *italic*, ~~removed~~, `code`, ==marked== text and [a link](./headings.md). It is long enough to run over several lines, so that line length and line height can be judged. Lantern is a made-up program that switches lamps on and off.

Version :var[version] needs runtime :var[runtime]. The [repository](:var[repo]) has the source.

## Lists

- First
- Second, with a longer text that wraps on a narrow screen so the indent of the second line can be checked
  - Nested
    - Deeper
- Third

1. One
2. Two
   1. Two and a bit
3. Three

- [x] Done
- [ ] Not done

## Quote

> Any lamp can be a smart lamp when you write the driver yourself.
>
> > Nested quote.

## Table

| Option | Type | Default | Meaning |
|:---|:---:|---:|---|
| `port` | number | 8080 | Port the server listens on |
| `host` | string | localhost | Address the server listens on |

### Wide table

| Region | January | February | March | April | May | June | July | August | September | October | November | December |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| eu-west | 1,204 | 1,190 | 1,310 | 1,280 | 1,150 | 1,090 | 1,010 | 1,060 | 1,220 | 1,340 | 1,410 | 1,480 |
| us-east | 2,204 | 2,190 | 2,310 | 2,280 | 2,150 | 2,090 | 2,010 | 2,060 | 2,220 | 2,340 | 2,410 | 2,480 |

## Image

![The Lantern panel with four lamps](../images/panel.png)

![A small lamp icon](../images/lamp.png "The lamp icon")

## Rule and footnote

A claim that needs a source.[^1]

---

[^1]: The source.

## Long words and addresses

https://example.com/a/very/long/address/that/does/not/contain/any/spaces/and/keeps/going/until/it/is/wider/than/a/phone?with=parameters&and=more

LANTERN_EXPERIMENTAL_DISTRIBUTED_SCHEDULER_MAXIMUM_CONCURRENT_CONNECTIONS
