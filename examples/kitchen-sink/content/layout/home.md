---
title: Light that follows your day
description: Lantern switches lamps on and off for you, and stays out of the way when you want to do it yourself.
layout: home
---

[Read the guide](./index.md) [See all components](../blocks/index.md)

```sh
lantern start
```

![The Lantern panel with four lamps](../images/panel.png)

## Every lamp in one place

Pick a part on the left to see it on the right. On a phone they simply follow each other.

:::showcase
### Start with the panel

It shows every lamp Lantern found, with its level and the room it is in.

![The panel](../images/panel.png){dark=../images/panel-dark.png}

### Write a schedule

A schedule is a short text file, so you can keep it with the rest of your settings.

```yaml title="evening.yml"
at: sunset
lamps: [porch, hall]
level: 40
```

### Follow it in the log

Each change is one line. Search it with the tools you already know.

```text
19:42 porch 0 → 40
19:42 hall 0 → 40
```
:::

## How it works

Here the picture follows the text while you scroll.

:::showcase{scroll}
### The clock wakes up

Lantern compares the time with each schedule.

![The panel](../images/panel.png)

### The driver sends a level

Every brand of lamp has its own driver.

![The lamp](../images/lamp.png)

### The lamp answers

No answer within a second means another try.

![The dark panel](../images/panel-dark.png)
:::

## Nothing to install twice

One program runs on the machine that is always on.

:::cta[Ready to try it with one lamp?]
It takes about five minutes, and you can undo it with one command.

[Read the guide](./index.md) [Ask a question](https://example.com/chat)
:::
