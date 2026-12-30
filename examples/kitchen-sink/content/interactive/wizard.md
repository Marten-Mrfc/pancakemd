---
title: Wizard
description: A nested list that asks one question at a time and ends in advice.
---

The text in the list is the whole component. It stays readable on GitHub and for agents.

:::wizard[Which lamp do I need?]{#which-lamp}
- Will it hang on a wall?
  - Yes → Is there a power outlet nearby?
    - Yes → Take the **Wall lamp**. It has a cable of 2 metres.
    - No → Take the **Battery lamp** and read about [clips](./video.mdx).
  - No → Take the **Desk lamp**.
:::

A result can be linked to, such as [the battery lamp](#which-lamp=yes.no).

## Options

The title is the first question when the list has no single item on top. `persist` remembers the answers until the tab closes, and `->` works as an arrow too.

:::wizard[Does the light turn on?]{persist}
- Yes, but it **flickers** -> Which level does it flicker at?
  - Only below 10% -> This is normal for older bulbs. Set a minimum:

    ```json title="lamp.json"
    { "minimum": 10, "maximum": 100, "name": "A long line to show that code scrolls inside the box on a phone" }
    ```
  - At every level -> Do these in order:
    - Turn the lamp off
    - Tighten the bulb
    - Turn it on again
- No -> Is the small light on the plug green?
  - Yes -> Replace the bulb.
  - No -> Try another outlet.
- Not sure -> Hold your hand near the bulb. If it is warm, the lamp works and the light is broken.
:::

## Awkward cases

:::wizard
- One question with one answer and `a → b` in code?
  - An answer that is so long that it needs several lines on a phone, because the writer wanted to be complete → Fine.
:::
