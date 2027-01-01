---
title: Code tour
description: A longer code block explained step by step, with the lines of each step lit up.
seoTitle: "Code walkthrough in Markdown | PancakeMD"
seoDescription: "Explain a longer code block step by step, with the lines of each step highlighted while the reader moves on."
keywords: [walkthrough, annotated code, code hike, explain code]
---

:::tour[A small image for a static site]
```dockerfile title="Dockerfile"
FROM oven/bun:1 AS build
WORKDIR /site
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM nginx:alpine
COPY --from=build /site/dist /usr/share/nginx/html
```

1. [1-2] **A stage only for building.** The name `build` is used again further down.
2. [3-4] **Dependencies first.** Docker reuses this layer until one of the two files changes.
3. [5-6] **Then the site itself.**
4. [8-9] **A clean start.** Only the finished pages go into the image, without Bun and `node_modules`.
:::

````md
:::tour[A small image for a static site]
```dockerfile title="Dockerfile"
FROM oven/bun:1 AS build
WORKDIR /site
…
```

1. [1-2] **A stage only for building.** The name `build` is used again further down.
2. [3-4] **Dependencies first.** Docker reuses this layer until one of the two files changes.
3. [5-6] **Then the site itself.**
4. [8-9] **A clean start.** Only the finished pages go into the image, without Bun and `node_modules`.
:::
````

Each step starts with a line or a range, counted from the top of the block. A step without one shows the whole block. A line that does not exist gives a warning.

## When to use it

Use a tour for 10 to 40 lines that readers have to understand, and not only copy. Explain why a line is there: what it does is often clear from the code.

| Your case | Use |
|---|---|
| One or two remarks | [Notes](./code-blocks.md#notes), or a label on the [marked lines](./code-blocks.md#options) |
| The code changes at each step | [A code group with `morph`](./code-groups.md#versions-of-the-same-code) |
| Readers type it themselves | [Steps](./steps.md) |

## For every reader

Readers move with the buttons, the arrow keys, or a click on a line. A long block scrolls along inside the tour. Without scripts, on paper and in the Markdown copy, the steps are a list below the code.

## Change its looks

The looks are in `Tour.css`. `npx pancakemd eject Tour` starts a stylesheet of your own.
