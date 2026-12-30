---
title: Changelog
description: What changed in the API, and what you have to do for it.
---

:::update[1.4]{date=2026-12-03 tags="feature"}
- [`POST /rates`](./api/rates/compare-rates.md) compares prices before you book.
- `Idempotency-Key` works on every `POST`.
:::

:::update[1.3]{date=2026-10-12 tags="deprecated"}
The parameter `state` of `GET /shipments` is now `status`. The old name works until 1 July 2027.
:::

:::update[1.2]{date=2026-08-24 tags="feature, fix"}
- Parcels that wait at a pick-up point have the status `waiting`.
- A `weight` of exactly 30 kg is no longer refused.
:::
