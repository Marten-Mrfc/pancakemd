---
title: Run it in production
description: Keep a worker running, choose how many jobs run at once, and notice when a queue grows.
badge: new
---

## Keep a worker running

A worker is an ordinary program. Let the system start it again when it stops:

:::code-group[Ways to run a worker]{syncKey=host}
```dockerfile title="Docker"
FROM node:24-slim
WORKDIR /app
COPY . .
RUN npm ci --omit=dev
CMD ["node", "worker.ts"]
```

```ini title="systemd"
[Service]
WorkingDirectory=/srv/shop
ExecStart=/usr/bin/node worker.ts
Restart=always
EnvironmentFile=/etc/shop.env

[Install]
WantedBy=multi-user.target
```

```yaml title="Compose"
services:
  worker:
    build: .
    command: node worker.ts
    restart: always
    environment:
      DATABASE_URL: postgres://app@db/shop
```
:::

On `SIGTERM` a worker takes no new jobs, finishes what it has, and then stops. A new version of your program can therefore go live at any moment.

## How many jobs at once

`concurrency` helps while jobs wait for something else, such as a mail server. After that, the database is the limit:

:::chart[Jobs per second, for a job that waits 50 ms]{type=line}
| Concurrency | One worker | Three workers |
|---|---|---|
| 1 | 19 | 57 |
| 4 | 76 | 226 |
| 16 | 298 | 860 |
| 64 | 1,050 | 2,140 |
| 256 | 1,820 | 2,310 |
:::

:::tip
Start with 4. For work that keeps the processor busy, such as pictures, take the number of cores.
:::

## Before you go live

:::checklist[Going live]{#live}
- [ ] `kettle migrate` is a step of the deploy
- [ ] The worker starts again by itself
- [ ] Jobs with money or mail are [safe to repeat](../blog/safe-to-repeat.md)
- [ ] You get a message when `kettle list` shows failed jobs
:::
