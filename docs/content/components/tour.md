---
title: Code tour
description: Explains a longer code block step by step, and highlights the lines of each step.
seoTitle: "Code walkthrough in Markdown | PancakeMD"
seoDescription: "Explain a longer code block step by step, with the lines of each step highlighted while the reader moves on."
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

Each step starts with a line or a range, counted from the top of the block. A step without one shows the whole block. Lines that do not exist are reported during the build.

Readers move with the buttons, the arrow keys, or a click on a line. A long block scrolls along inside the tour. Without JavaScript the steps are a list below the code.

For one or two remarks, mark the lines in the [code block](./code-blocks.md) instead.
