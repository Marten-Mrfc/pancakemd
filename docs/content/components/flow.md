---
title: State flow
description: Shows the states something can be in, and lets readers step from one to the next.
seoTitle: "State diagram that readers step through | PancakeMD"
seoDescription: "Show the states something can be in, and let readers go from one to the next, written in Markdown."
---

::::demo
:::flow[Order]{#order}
- **Placed**: We have the order, but not the money.
  - Can be cancelled: yes
  - The payment arrives → Paid
  - Three days pass → Cancelled
- **Paid**: The warehouse packs the parcel.
  - Can be cancelled: yes
  - The parcel leaves → Shipped
- **Shipped**: The parcel is with the carrier.
  - Can be cancelled: no
- **Cancelled**: Nothing was charged.
  - Can be cancelled: no
:::
::::

Each item is a state. Below it, in a nested list:

- `Label → State` is a button to another state. `->` works too.
- `Name: value` is a fact. It lights up when a move changes it.
- Anything else is shown as a note.

A move to a state that does not exist is reported during the build, with the names that do.

The first state is the one to begin with, unless `start` names another: `:::flow[Order]{start=paid}`. With a name of its own, such as `{#order}`, a link can open it at a state: [`#order=shipped`](#order=shipped).
