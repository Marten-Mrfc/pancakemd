---
title: Asides
description: Tips, warnings and other remarks that stand apart from the text.
seoTitle: "Markdown callouts and admonitions | PancakeMD"
seoDescription: "How to write callouts in Markdown: note, tip, warning, danger and more, with a title of your own. GitHub alerts such as [!NOTE] work too."
keywords: [admonition, callout, alert, note, warning, tip, danger]
searches: [callout, admonition, warning]
---

::::demo
:::warning[Everybody is signed out]
Changing this key ends all sessions. Do it when few people are working.
:::
::::

The title is optional. Without one, the aside is called after its variant.

## When to use it

Use an aside for what a reader must not miss, or may skip. Two or three on a page is enough: when everything stands out, nothing does.

| What you want to say | Use |
|---|---|
| Something that everybody has to read anyway | Normal text |
| A long explanation for a few readers | [Details](./details.md) |
| A dangerous step that most people should not take | [Spoiler](./spoiler.md) |
| What readers need before they start | [Requirements](./quotes-and-buttons.md#requirements) |

## Variants

Choose by what happens when a reader skips it:

:::danger
They lose something. This deletes every backup, and cannot be undone.
:::

:::warning
They get into trouble. Other users are signed out when you change this key.
:::

:::tip
They work slower. Press the up arrow to run the last command again.
:::

:::info
They miss a fact. Uploads are limited to 20 MB.
:::

:::note
They miss some background. The old address keeps working until March.
:::

:::success
They don't know that it worked. The page now shows your own logo.
:::

There is also `important`, `caution`, `example`, `experimental`, `deprecated`, `bug` and `performance`.

The alerts of GitHub give the same blocks. Use them in files that people also read on GitHub:

:::demo
> [!TIP]
> Press the up arrow to run the last command again.
:::

`[!NOTE]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]` work too.

## Options

| Option | What it does |
|---|---|
| `icon=moon` | Another [icon](./badges-and-icons.md#icons). `icon=false` leaves it out |
| `tone=special` | Another colour: `info`, `tip`, `success`, `warning`, `danger`, `note` or `special` |
| `collapsible` | Closed until the reader opens it. Add `open` to start open |
| `id=name` | Lets you link to it with `#name` |

::::demo
:::note[Why midnight in UTC?]{icon=moon tone=special collapsible}
Servers in different countries then start a report at the same moment.
:::
::::

## Change its looks

One token for each colour goes in your [styles](../guide/styles.md): `--pc-aside-info`, `-warning`, `-danger`, `-success`, `-tip`, `-note`, `-example` and `-experimental`. Text and frame both use it, so keep a contrast of 4.5 to 1:

```css title="components/brand.css"
:root {
	--pc-aside-info: light-dark(#4338ca, #a5b4fc);
}
```

For more than the colour, `npx pancakemd eject Aside` gives you `Aside.css`.
