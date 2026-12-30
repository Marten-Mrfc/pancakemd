---
title: Scheduling
description: Run a job later, or again and again.
---

## Later

```ts
await remind.add({ user: 42 }, { delay: "3 days" });
await remind.add({ user: 42 }, { at: new Date("2027-01-01T09:00:00Z") });
```

## Repeating

```ts title="jobs.ts"
export const report = queue("report", sendReport);

await report.every("0 7 * * 1", { timeZone: "Europe/Amsterdam" });
```

This runs every Monday at 7:00. `timeZone` exists :since[1.6]. Without it, the times are in UTC.

Call `every` when the worker starts. A second call with the same queue replaces the schedule, so a restart does not add a copy.

| Field | Values |
|---|---|
| Minute | 0 to 59 |
| Hour | 0 to 23 |
| Day of the month | 1 to 31 |
| Month | 1 to 12 |
| Day of the week | 0 to 6, Sunday is 0 |

:::details[What if all workers were off at that time?]
The job runs once when the first one returns, not once for each time it missed.
:::

:::quiz[When does `30 6 1 * *` run?]
- [ ] Every day at 6:30
  - That is `30 6 * * *`.
- [x] At 6:30 on the first day of every month
- [ ] Every Monday at 6:30
  - The last field is the day of the week. That is `30 6 * * 1`.
:::
