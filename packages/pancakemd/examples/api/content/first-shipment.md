---
title: Your first shipment
description: Get a test key, book a courier and follow the parcel.
---

:::steps{checkable}

1. Make a [test key](./signing-in.md) under **Settings → API keys**.
2. Book a shipment:

   ::endpoint[POST /shipments]{to="./api/shipments/create-shipment.md"}

   ```json title="Request"
   {
     "from": { "name": "Ada Jansen", "street": "Oosterdokskade 143", "postcode": "1011 DL", "city": "Amsterdam" },
     "to": { "name": "Noor de Vries", "street": "IJpromenade 1", "postcode": "1031 KT", "city": "Amsterdam" },
     "weight": 1200
   }
   ```

3. Keep the `id` from the answer:

   ```json title="Answer" {2}
   {
     "id": "shp_8K2m",
     "status": "booked",
     "weight": 1200
   }
   ```

4. Ask for that shipment to see where the parcel is:

   ::endpoint[GET /shipments/{id}]{to="./api/shipments/get-shipment.md"}

:::

:::tip[Hear about it instead of asking]
Set a [webhook](./webhooks.md) address, and Parcelroute calls it when a parcel is delivered.
:::
