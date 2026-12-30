---
title: Signing in
description: Keys for testing and for real, and how to send one along.
---

Every request needs a key. Make one under **Settings → API keys**. There are two kinds:

:::table{compare}
| | Test, `pr_test_…` | Live, `pr_live_…` |
|---|---|---|
| Books a real courier | no | yes |
| Costs money | no | yes |
| Sends webhooks | yes | yes |
| Requests per minute | 60 | 600 |
:::

## Try a key

Fill in the id of a shipment, and the command below is ready to copy. The key comes from your terminal, so it does not end up in a file:

:::try[Your shipment]
- `SHIPMENT_ID`: Id from an answer or the dashboard, such as `shp_8K2m`
:::

```sh
export PARCELROUTE_KEY=pr_test_…
curl https://test.parcelroute.example/v1/shipments/SHIPMENT_ID \
  -H "Authorization: Bearer $PARCELROUTE_KEY"
```

:::danger[Keep live keys on your server]
Anyone who has the key can book on your account. Never put one in a web page, an app or a repository.
:::

## Replace a key

:::steps

1. Make a second key in the dashboard.
2. Put it on your server.
3. Look at **Last used** beside the old key. Delete it once that date stands still.

:::
