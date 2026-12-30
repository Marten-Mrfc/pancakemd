---
title: Follow a parcel
description: The states of a shipment, and what can happen in each.
---

The field `status` says where a parcel is. Choose what happens next:

:::flow[A shipment]{#shipment}
- **booked**: A courier is on the way to the sender.
  - Can be cancelled: yes
  - The courier has the parcel → collected
  - You cancel → cancelled
- **collected**: The parcel is on its way.
  - Can be cancelled: no
  - Somebody signs → delivered
  - Nobody is home → waiting
- **waiting**: The parcel is at a pick-up point for seven days.
  - Can be cancelled: no
  - The receiver picks it up → delivered
  - Seven days pass → returned
- **delivered**: The receiver has it.
- **returned**: The parcel is back at the sender.
- **cancelled**: Nothing was charged.
:::

## How long it takes

:::chart[Median hours from booking to delivery]
| Distance | Weekday | Weekend |
|---|---|---|
| Same city | 3 | 6 |
| Same country | 19 | 41 |
| Neighbouring country | 44 | 68 |
:::

Do not ask for the status more than once a minute. A [webhook](./webhooks.md) is faster and costs no requests.
