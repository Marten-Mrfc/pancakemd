---
title: Errors
description: The status codes of the API and what to do about each.
---

An error has a `code` for your program and a `message` for you.

```json
{
  "code": "address_not_found",
  "message": "No courier delivers to this postcode."
}
```

:::table{sortable}
| Status | Means | What to do |
|---:|---|---|
| 400 | A field is missing or wrong | Read `message`, and don't send the same request again |
| 401 | The key is missing or wrong | Check the [`Authorization` header](./signing-in.md) |
| 404 | No such shipment | Check the id, and whether the key is for test or live |
| 409 | The courier already has the parcel | It can no longer be [cancelled](./statuses.md) |
| 429 | Too many requests | Wait the seconds in `Retry-After` |
| 503 | We are busy or being repaired | Try again, and wait longer each time |
:::

## Should I send it again?

:::wizard[Is it safe to try again?]{#again}
- Did you get an answer?
  - Yes → Is the status 429 or 503?
    - Yes → Wait the seconds in `Retry-After`, then send the same request.
    - No → No. The answer will be the same until you change the request.
  - No, the line broke → Did you send an `Idempotency-Key`?
    - Yes → Yes. A second request with the same key books nothing twice.
    - No → First [list your shipments](./api/shipments/list-shipments.md). The first request may have worked.
:::
