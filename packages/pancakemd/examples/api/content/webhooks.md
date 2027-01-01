---
title: Webhooks
description: Let Parcelroute call your server when a parcel arrives.
---

Fill in an address under **Settings → Webhooks**. Parcelroute then sends a `POST` with the shipment as soon as it is delivered. The [reference](./api/webhooks.md) has all fields.

## Check who is calling

Anyone can send a request to your address. Each real one has a header `Parcelroute-Signature`: an HMAC of the body, made with the secret beside the address. Compare it before you trust the body:

:::code-group[Check the signature]{picker syncKey=api-language alternatives}
```js title="JavaScript"
import { createHmac, timingSafeEqual } from "node:crypto";

export function isFromParcelroute(body, signature, secret) {
	const expected = createHmac("sha256", secret).update(body).digest();
	const given = Buffer.from(signature, "hex");
	return given.length === expected.length && timingSafeEqual(given, expected);
}
```

```python title="Python"
import hashlib
import hmac


def is_from_parcelroute(body: bytes, signature: str, secret: str) -> bool:
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
```

```php title="PHP"
function is_from_parcelroute(string $body, string $signature, string $secret): bool
{
    return hash_equals(hash_hmac('sha256', $body, $secret), $signature);
}
```
:::

To test your own code, make a signature yourself. This is the one for a small body and the secret `whsec_test`:

```js run
import { createHmac } from "node:crypto";

const body = '{"id":"shp_8K2m","status":"delivered"}';
console.log(createHmac("sha256", "whsec_test").update(body).digest("hex"));
```

:::output
```text
74d0ebfa839ff8a8e8c1b6e353990022d56be00b5b33f83015b9e7bcd4fb528b
```
:::

:::caution[Use the body as it came in]
Reading the JSON and writing it again can change spaces, and then the signature is different.
:::

## When your server does not answer

Answer with any status from 200 to 299 within ten seconds. Otherwise the call comes again:

| Try | After |
|---|---|
| 2 | 1 minute |
| 3 | 10 minutes |
| 4 | 1 hour |
| 5 | 1 day |

The same call can therefore arrive twice. Keep the `id` of what you handled, and skip what you know.
