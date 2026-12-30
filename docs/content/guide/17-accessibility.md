---
title: Accessibility
description: What PancakeMD does so that everyone can use your site, and what only you can do.
seoTitle: "Accessible documentation (WCAG 2.2) | PancakeMD"
seoDescription: "What PancakeMD does to meet WCAG 2.2 AA, for keyboards, screen readers and contrast, and what you have to do yourself."
keywords: [wcag, a11y, screen reader, keyboard, contrast]
---

PancakeMD's own parts are made to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/), levels A and AA. That is the standard most laws refer to. Your texts, pictures and videos have to meet it as well, and no tool can do that for you.

## What readers can do

- Everything works with the keyboard. The first :kbd[Tab] on a page offers a link past the menus, and :kbd[Escape] closes what is open.
- Anything that can be dragged also has another way. The edge of the sidebar and a comparison take a click or the arrow keys, and an open image has buttons to zoom and move it.
- Text can grow to 200%, and a page still fits on a screen of 320 pixels. Only wide tables, code, formulas and diagrams scroll sideways, each in its own box.
- Motion stops when the reader's device asks for less of it. More contrast and the high contrast mode of Windows work too.
- The :kbd[/] key opens search. That can get in the way of speech control, so readers can turn it off: type `>` in search and choose "Turn off the / shortcut".

## What you have to do

| Do this | Why |
|---|---|
| Describe pictures: `![The thermostat, set to 21 degrees](panel.png)` | A screen reader reads the description instead. Leave it empty for decoration |
| Give a [video](../components/video.md) with sound `captions` | Readers who cannot hear it, or have their sound off. The build warns when they are missing |
| Say in the text what a silent clip shows | `alt` names the clip, but does not replace what happens in it |
| Use headings in order, `##` and then `###` | Many readers go from heading to heading, and a skipped level looks like a missing part |
| Write links that say where they go | "Read about schedules" makes sense in a list of links, "click here" does not |
| Do not rely on colour or place alone | "The red button on the right" says nothing to some readers |
| Set [`languages`](./13-languages.md) when the site is not in English | It decides how a screen reader pronounces the text |

## When you change the looks

The colours of the default theme have enough contrast, in light and dark. An accent of your own is adjusted until text in it can be read. When you replace other [style tokens](../reference/04-tokens.md), check that text has a contrast of at least 4.5 to 1 with what is behind it, and that lines around fields have 3 to 1.

In a [component of your own](./06-components.md), use a real `<button>` or `<a>` for what can be clicked, and call `announce` when something changes that a reader cannot see.

## How it is checked

Every component has a page on which a browser looks for faults, on a computer and a phone, in light and dark. The tests also walk through each page with the keyboard. The criteria that need a person were gone through by hand, and the main parts were listened to with Orca, a screen reader for Linux. NVDA, JAWS and VoiceOver have not been tried yet.

If something does not work for you or your readers, please [report it](https://github.com/Marten-Mrfc/pancakemd/issues).
