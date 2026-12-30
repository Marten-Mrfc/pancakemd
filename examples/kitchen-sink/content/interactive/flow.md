---
title: Flow
description: States with facts, and the moves between them.
---

:::flow[Bulb]{#bulb}
- **Off**: The filament is cold.
  - Power: 0 W
  - Colour: none
  - Press the button → Warming up
- **Warming up**: The filament glows, but the light is still dim.
  - Power: 7 W
  - Colour: orange
  - Two seconds pass → On
  - Press the button → Off
- **On**
  - Power: 4 W
  - Colour: white
  - Press the button → Off
  - The current is too high → Broken
- **Broken**: Replace the bulb. See [the wizard](./wizard.md).
  - Power: 0 W
  - Colour: none
:::

A link can open a state, such as [the broken bulb](#bulb=broken).

## Options

`start` picks the first state. Text above the list stays visible.

:::flow{start="Half open"}
Turn the knob to move the shutter.

- **Closed**
  - Light: `0%`
  - Turn right -> Half open
- **Half open**
  - Light: `50%`
  - The knob clicks here.
  - Turn right -> Open
  - Turn left -> Closed
- **Open**
  - Light: `100%`
  - Turn left -> Half open
:::

## Awkward cases

A long state, many states, and a move without a label:

:::flow[Delivery with a long title that wraps on a phone]
- **Ordered**: We have your order.

  ```json title="order.json"
  { "state": "ordered", "note": "A long line to show that code scrolls inside the box on a phone" }
  ```
  - → Packed
- **Packed**
  - → Sent
- **Sent**
  - → Delivered
  - The address is wrong → Returned
- **Delivered**
- **Returned**
  - Send it again → Sent
:::
