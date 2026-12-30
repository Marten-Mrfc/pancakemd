---
title: The life of a job
description: The states a job goes through, from added to done.
---

Every job is one row in `kettle_jobs`. Its `state` says where it is. Choose what happens, and follow a job:

:::flow[A job]{#job}
- **waiting**: The job is saved, and no worker has it yet.
  - Attempts left: 5
  - A worker is free → active
- **active**: A worker runs the handler.
  - Attempts left: 4
  - The handler returns → done
  - The handler throws → delayed
  - The handler throws `Stop` → failed
- **delayed**: Something went wrong. The job waits for its next attempt.
  - Attempts left: 4
  - The time is up → waiting
  - That was the last attempt → failed
- **done**: Finished. The row is removed after a day.
- **failed**: Kettle gave up. The row stays for 30 days, with the last error.
  - `kettle retry` → waiting
:::

## What a failure looks like

The worker writes one line per event. This is a mail server that was away for a moment:

```log title="worker.log" collapse-traces highlight="mail #81"
2026-11-20 09:14:02 INFO  mail #81 started
2026-11-20 09:14:07 ERROR mail #81 failed: connect ETIMEDOUT 192.0.2.10:587
    at TCPConnectWrap.afterConnect (node:net:1611:16)
    at async send (/app/mail.js:14:3)
    at async run (/app/node_modules/kettle/worker.js:88:5)
2026-11-20 09:14:07 WARN  mail #81 waits 10 seconds for attempt 2 of 5
2026-11-20 09:14:12 INFO  resize #82 started
2026-11-20 09:14:12 INFO  resize #82 done in 84 ms
2026-11-20 09:14:17 INFO  mail #81 started
2026-11-20 09:14:18 INFO  mail #81 done in 612 ms
```

[Retries](./retries.md) tells how long a job waits, and how to change that.
