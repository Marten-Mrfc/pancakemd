---
title: Tools below each other
description: Everything with a question, a field or a button of its own, to compare heads, edges and spacing.
order: 90
---

A paragraph above the first one, to see where the text starts.

:::quiz[A server answers with status 503. What should a client do?]
- [ ] Give up, because the address is wrong
  - That is what 404 says.
- [x] Try again later
  - The server is too busy or being repaired.
:::

:::wizard[Where do I report this?]
- Can someone abuse it to get at data?
  - Yes → Write to **security@example.com**.
  - No → Does it also happen in the newest version?
    - Yes → Open an issue.
    - No → Update.
:::

:::flow[Order]
- **Placed**: We have the order, but not the money.
  - Can be cancelled: yes
  - The payment arrives → Paid
  - Three days pass → Cancelled
- **Paid**: The warehouse packs the parcel.
  - Can be cancelled: yes
- **Cancelled**: Nothing was charged.
  - Can be cancelled: no
:::

:::chart[Diameter of the inner planets]
| Planet | Diameter |
|---|---|
| Mercury | 4,879 km |
| Venus | 12,104 km |
| Earth | 12,756 km |
| Mars | 6,792 km |
:::

:::checklist[Before you publish]
- [x] The build has no warnings
- [ ] The address is in the config
- [ ] Someone else has read the first page
:::

:::decide[Which database?]
| Writers | Needs search | Choice |
|---|---|---|
| One | No | SQLite |
| One | Yes | SQLite with FTS5 |
| Many | Any | PostgreSQL |
:::

:::try[Your server]
- `YOUR_USER`: Name you log in with, such as `deploy`
- `YOUR_DOMAIN`: Address of the server, such as `example.com`
:::

```bash
ssh YOUR_USER@YOUR_DOMAIN
```

:::tour[Two stages]
```dockerfile
FROM oven/bun:1 AS build
RUN bun run build

FROM nginx:alpine
COPY --from=build /site/dist /usr/share/nginx/html
```

1. [1-2] **A stage only for building.**
2. [4-5] **A clean start.**
:::

:::replay[Start a branch]
```console
$ git switch --create fix-typo
Switched to a new branch 'fix-typo'
```
:::

A paragraph below the last one.

:::quiz[Is the line above a heading drawn once?]
- [x] Yes
- [ ] No
:::

## A heading after a tool

:::flow[Lamp]
- **Off**: Dark.
  - Press → On
- **On**: Light.
  - Press → Off
:::
