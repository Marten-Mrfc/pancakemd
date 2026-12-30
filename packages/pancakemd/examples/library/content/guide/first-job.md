---
title: Your first job
description: Define a queue, add a job to it and run a worker.
---

:::steps

## Define the queue

```ts title="jobs.ts"
import { queue } from "kettle"; // (1)

interface Resize {
	path: string;
	width: number;
}

export const resize = queue<Resize>( // (2)
	"resize",
	async ({ path, width }, job) => {
		job.log(`Resizing ${path} to ${width}px`); // (3)
	},
);
```

1. Everything you need while you build comes from this one import.
2. A queue has a name and a handler. The type between `<` and `>` is what a job carries.
3. What you log stays with the job, so you find it back when something fails.

## Add a job

Call `add` from a request handler. It returns as soon as the job is saved.

```ts title="upload.ts" ins={3}
export async function upload(file: File) {
	const path = await save(file);
	await resize.add({ path, width: 1200 });
	return { path };
}
```

## Start a worker

```ts title="worker.ts"
import { work } from "kettle";
import { resize } from "./jobs";

await work([resize], { concurrency: 4 });
```

```console title="Terminal"
$ node worker.ts
kettle  listening on resize, 4 at a time
kettle  resize #1  Resizing uploads/cat.jpg to 1200px
kettle  resize #1  done in 84 ms
```

:::

:::tip
Run the worker in the same process as your web server while you build. Split them when the jobs start to slow down requests.
:::
