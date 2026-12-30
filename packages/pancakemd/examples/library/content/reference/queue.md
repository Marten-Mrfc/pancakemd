---
title: queue
description: Make a queue, and the methods it has.
icon: layers
---

```ts
function queue<Data>(name: string, handler: Handler<Data>, options?: QueueOptions): Queue<Data>;
```

## Options

::options{from="./queue-options.ts#QueueOptions"}

## Methods

### add

```ts
add(data: Data, options?: { delay?: Duration; at?: Date; key?: string }): Promise<Job>;
```

With `key`, a job that is still waiting with the same key is not added again.

### every

```ts
every(cron: string, options?: { timeZone?: string; data?: Data }): Promise<void>;
```

See [scheduling](../guide/scheduling.md) for the five fields of `cron`.

### jobs

```ts
jobs(state?: "waiting" | "active" | "delayed" | "failed"): Promise<Job[]>;
```

Without a state, it gives the jobs that wait. [The life of a job](../guide/job-states.md) explains each state.
