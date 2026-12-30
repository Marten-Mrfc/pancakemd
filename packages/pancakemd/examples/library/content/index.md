---
title: Background jobs that survive a restart
description: Kettle keeps jobs in your Postgres database and runs them in your own process. No extra server.
layout: home
---

[Get started](./guide/first-job.md) [API reference](./reference/queue.md)

```sh
npm install kettle
```

```ts title="jobs.ts"
import { queue } from "kettle";

export const mail = queue<{ to: string }>("mail", async ({ to }) => {
	await send(to, "Welcome");
});

await mail.add({ to: "ada@example.com" });
```

## Why a queue at all

A visitor who signs up should not wait for a mail server. Put the slow work in a queue, answer the request, and let a worker do the rest. When the mail server is down, the job stays and runs later.

:::cards
- :icon[database] [Keep what you have](./guide/install.md) — One table in Postgres. Nothing new to run or to back up
- :icon[rotate-cw] [Retries built in](./guide/retries.md) — A failed job waits longer before each new attempt
- :icon[braces] [Typed from end to end](./reference/queue.md) — The handler and `add` share one type
:::

## One job, three moments

:::showcase
### Add it

`add` returns as soon as the job is saved.

```ts title="upload.ts"
await resize.add({ path, width: 1200 });
```

### Run it

A worker picks it up, in your own process or another one.

```ts title="worker.ts"
await work([resize], { concurrency: 4 });
```

### Retry it

When the handler throws, the job waits and runs again.

```ts title="jobs.ts"
export const resize = queue<Image>("resize", run, { attempts: 8 });
```
:::

## Does it fit?

:::table{compare}
| | Kettle | A queue server | A `cron` line |
|---|---|---|---|
| Survives a restart | yes | yes | no |
| Tries again by itself | yes | yes | no |
| Saved together with your data | yes | no | no |
| Works without another server | yes | no | yes |
| Millions of jobs a minute | no | yes | no |
:::

## From the blog

::posts{from="/blog" limit=2}

:::cta[Try it in your own project]
You need Postgres and five minutes.

[Install Kettle](./guide/install.md)
:::
