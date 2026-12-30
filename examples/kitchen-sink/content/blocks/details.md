---
title: Details
description: A collapsible section for text that only some readers need.
---

:::details[Why does the lamp flicker?]
The driver retries three times before it gives up. Each retry is visible as a flicker.
:::

## Options

### Open from the start

:::details[Already open]{open}
This one starts expanded.
:::

### Linkable

[Jump to the linkable block](#power-loss), which has its own id.

:::details[What happens on power loss?]{id=power-loss}
The last state is restored within a second.
:::

### One at a time

Blocks with the same name close each other.

:::details[First of the group]{name=faq}
Opening another one closes this.
:::

:::details[Second of the group]{name=faq}
Opening another one closes this.
:::

:::details[Third of the group]{name=faq}
Opening another one closes this.
:::

## Awkward cases

:::details
No label at all.
:::

:::details[A label with **bold**, `code` and "quotes" that is also long enough to wrap onto a second line on a phone]
Body.
:::

::::details[With an aside and code inside]
:::note
Four colons outside, three inside.
:::

```sh
lantern doctor --verbose
```
::::
