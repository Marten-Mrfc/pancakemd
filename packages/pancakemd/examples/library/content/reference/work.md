---
title: work
description: Start a worker for one or more queues.
icon: play
---

```ts
function work(queues: Queue[], options?: WorkOptions): Promise<void>;
```

The promise is there until the worker stops, so `await work(…)` is the last line of a program.

## Options

::options{from="./queue-options.ts#WorkOptions" prefix="work"}

## Example

```ts title="worker.ts"
import { work } from "kettle";
import { charge, mail } from "./jobs";

await work([mail, charge], {
	concurrency: 8,
	onFailed: (job, error) => report(`${job.queue} #${job.id}: ${error.message}`),
});
```
