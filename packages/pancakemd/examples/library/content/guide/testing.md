---
title: Testing
description: Run jobs in a test without a database.
---

In a test you want to know two things: that the right job was added, and that the handler does its work. `kettle/test` covers both without Postgres.

:::tour[A test of an upload]
```ts title="upload.test.ts"
import { expect, test } from "vitest";
import { drain, testQueues } from "kettle/test";
import { resize } from "./jobs";
import { upload } from "./upload";

testQueues();

test("an upload is resized", async () => {
	await upload(new File(["…"], "cat.jpg"));

	expect(await resize.jobs()).toHaveLength(1);
	await drain(resize);
	expect(await resize.jobs()).toHaveLength(0);
});
```

1. [6] **Keep jobs in memory.** From here on, no queue in this file needs a database.
2. [9] **Call your own code.** It adds the job, as it does for a visitor.
3. [11] **Look at the queue.** `jobs()` gives the jobs that wait.
4. [12] **Run them.** `drain` runs the waiting jobs one by one, and throws the first error.
:::

A handler that fails therefore fails the test. To test the handler alone, export it and call it as any other function.
