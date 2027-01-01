---
title: State flow
description: The states something can be in, which readers step through.
seoTitle: "State diagram that readers step through | PancakeMD"
seoDescription: "Show the states something can be in, and let readers go from one to the next, written in Markdown."
keywords: [state machine, lifecycle, status, transitions, workflow]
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

Press a button, and the order moves to its next state. What changed lights up.

## When to use it

Use it for things with a life of their own: an order, a connection, a job. Readers ask "what can happen now?", and get the answer for the state they are in.

| Your case | Use |
|---|---|
| A picture of all states at once | [`stateDiagram`](./diagrams.md) |
| The reader has to do something | [Steps](./steps.md) |
| The states as a list to look up | [Table](./tables.md) |

## How to write it

Each item of the list is a state, with its name in bold. Below it, in a nested list:

| You write | You get |
|---|---|
| `The parcel leaves → Shipped` | A button to another state. `->` works too |
| `Can be cancelled: yes` | A fact, which lights up when a move changes it |
| Anything else | A note |

A move to a state that does not exist gives a warning, with the names that do.

## Options

| Option | What it does |
|---|---|
| `start=paid` | The state to begin with. Without it, the first |
| `#order` | A name, so that a link can open it at a state: [`#order=shipped`](#order=shipped) |


## Change its looks

The looks are in `Flow.css`. `npx pancakemd eject Flow` starts a stylesheet of your own.
