---
title: Spoiler
description: Hides a section behind a card that says why, until the reader asks for it.
---

Use a spoiler for advice that most readers should not follow, and for answers they may want to find first.

:::spoiler[Not recommended]{reason="The next update replaces this file, so your changes disappear." button="Show me anyway" variant=warning}
## Edit the firmware settings by hand

Stop the lamp first, then change the file and start it again.

```json
{ "lamp": { "name": "Desk", "maximum": 80, "fade": 400 } }
```
:::

A link to [a heading inside](#edit-the-firmware-settings-by-hand) opens the section first.

## Options

:::spoiler[This erases the lamp]{reason="All schedules and scenes are gone after a reset. There is no way back." button="I have a backup" hide="Close" variant=danger}
Hold the button for ten seconds until the light blinks **three times**. Then follow the [video](./video.mdx).
:::

:::spoiler[Answer]{variant=info button="Show the answer"}
The lamp draws 0.4 watts when it is off.
:::

:::spoiler[Open from the start]{open reason="Readers can still fold it away."}
Useful when the text matters to most people, but not on a second visit.
:::

## Awkward cases

:::spoiler
No title, no reason and one short line.
:::

::::spoiler[Another one inside, with a title that is long enough to need more than one line on a phone]{reason="The outer fence has four colons."}
Before the inner section.

:::spoiler[Inner section]{variant=info}
- One
- Two
- Three
:::

| Level | Watts |
|---|---|
| 10 | 1.2 |
| 80 | 8.9 |
::::
