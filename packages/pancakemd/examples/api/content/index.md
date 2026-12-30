---
title: Parcelroute API
description: Book a courier, follow the parcel and hear when it arrives.
---

The API takes JSON and answers with JSON. Start with a test key, which books nothing and costs nothing.

:::cards{cols=2}
- :icon[package] [Your first shipment](./first-shipment.md) — From a key to a tracking number
- :icon[book-open] [API reference](./api/index.md) — Every endpoint, with a request to copy
- :icon[webhook] [Webhooks](./webhooks.md) — Hear about a delivery instead of asking
- :icon[circle-alert] [Errors](./errors.md) — What the codes mean and what to do
:::

## The most used requests

::endpoint[POST /shipments]{to="./api/shipments/create-shipment.md"}

::endpoint[GET /shipments/{id}]{to="./api/shipments/get-shipment.md"}

::endpoint[POST /rates]{to="./api/rates/compare-rates.md"}

:::details[Do you have a library for my language?]
Not yet. Each endpoint has a request in curl, JavaScript, Python, Go and PHP that works as it is. Tools that read OpenAPI can make a library from the file on the [overview](./api/index.md).
:::
