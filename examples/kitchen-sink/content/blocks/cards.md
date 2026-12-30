---
title: Cards
description: Links to other pages that say what the reader finds there.
---

:::cards
- :icon[rocket] [Steps](./steps.mdx) — A numbered procedure that is easy to follow.
- :icon[layers] [Tabs](./tabs.mdx) — Alternatives for different readers in the same place.
- :icon[lightbulb] [Asides](./aside.md) — A box beside the main text.
:::

## Options

### Written out

::::cards{cols=2}
:::card[Install Lantern]{href=./steps.mdx icon=download}
With a package manager or from the archive.
:::
:::card[Report a problem]{href=https://example.com/issues icon=bug tone=danger}
Links to another site get a different arrow.
:::
::::

### With an image, or side by side

::::cards{cols=2}
:::card[The panel]{href=./index.md image=../images/panel.png}
Everything about your lamps on one screen.
:::
:::card[No link]{icon=info horizontal}
A card without a link does not react to the pointer. It can hold **any** content:

- such as
- a list
:::
::::

### Pictures in the list

:::cards
- ![](../images/panel.png) [The panel](./index.md) — Everything about your lamps on one screen.
- ![The panel](../images/panel.png) [Steps](./steps.mdx)
:::

### The card of a page

The title and the description come from the page itself, so they never go stale.

::page{to=./steps.mdx}

::page[With its own title]{to=./tabs.mdx icon=layers}

## Awkward cases

### Only titles

:::cards
- [Steps](./steps.mdx)
- [Tabs](./tabs.mdx)
- **Not a link**
:::

### Long words, and a link inside the text

:::cards
- [LANTERN_EXPERIMENTAL_DISTRIBUTED_SCHEDULER_MAXIMUM](./steps.mdx) — Read [the other page](./tabs.mdx) first, or do not.
- [A title that is long enough to need more than one line in a narrow card](./tabs.mdx) — Short.
:::
