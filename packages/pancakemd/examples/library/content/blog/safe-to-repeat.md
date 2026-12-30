---
title: Jobs that are safe to run twice
description: Why a queue runs some jobs again, and three ways to make that harmless.
date: 2026-09-30
authors: [tom]
tags: [guide]
---

A worker can lose power after it sent a mail and before it saved that it did. Kettle then runs the job again, because a lost mail is usually worse than a double one.

<!-- truncate -->

## Give the other side a key

Most payment and mail services accept a key with a request and ignore a second one with the same key. The job id is a good key.

```ts
await payments.charge(order, { idempotencyKey: job.id });
```

## Write down what you did

Set a column such as `welcomed_at` in the same transaction as the work, and stop early when it is set.

## Make the work itself repeatable

Writing a resized file to the same path twice does no harm. Appending a line to it does.
