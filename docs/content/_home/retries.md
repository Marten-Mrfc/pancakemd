---
title: Retries
description: What happens when a job fails, and how to change it.
---

A handler that throws has not finished. Kettle keeps the job and tries again, and waits longer each time.

:::tip[Nothing to set up]
Every queue gets five attempts, unless you ask for more.
:::

| Attempt | Waits before it |
|---|---|
| 1 | nothing |
| 2 | 10 seconds |
| 3 | 1 minute |
| 4 | 10 minutes |
| 5 | 1 hour |

## Change the schedule

```ts title="jobs.ts" {2-3}
export const charge = queue<{ order: string }>("charge", chargeOrder, {
	attempts: 8,
	backoff: (attempt) => attempt * 30_000,
});
```

:::danger[A job can run twice]
A worker that loses power after your handler finished, but before Kettle saved that, runs the job again. Make anything with money or mail safe to repeat, for example with a key that the other side remembers.
:::

## Give up at once

Some errors will never pass, such as a card that was declined. Throw `Stop` and the job goes to the failed list without another attempt.

```ts
import { Stop } from "kettle";

if (result.code === "card_declined") {
	throw new Stop(result.message);
}
```

:::details[Where do failed jobs go?]
They stay in `kettle_jobs` with the state `failed` and the last error. `npx kettle retry <id>` puts one back in its queue.
:::
