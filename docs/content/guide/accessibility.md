---
title: Accessibility
description: What works for every reader from the start, and the seven things that only you can do.
seoTitle: "Accessible documentation (WCAG 2.2) | PancakeMD"
seoDescription: "What PancakeMD does to meet WCAG 2.2 AA, for keyboards, screen readers and contrast, and what you have to do yourself."
keywords: [wcag, a11y, screen reader, keyboard, contrast, captions, alt text, zoom]
---

Some of your readers use a keyboard, a screen reader or large text. The parts of PancakeMD are made for them too, to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at levels A and AA, the standard that most laws refer to. Your texts, pictures and videos have to meet it as well, and no tool can do that for you.

## What you have to do

:::checklist[For every page]
- [ ] **Describe pictures**: `![The thermostat, set to 21 degrees](panel.png)`. A screen reader reads that. Leave it empty for decoration
- [ ] **Use headings in order**, `##` and then `###`. Many readers go from heading to heading, and a skipped level looks like a missing part
- [ ] **Say where a link goes**. "Read about schedules" makes sense in a list of links, and "click here" does not
- [ ] **Do not rely on colour or place alone**. "The red button on the right" says nothing to some readers
- [ ] **Give a [video](../components/video.md) with sound `captions`**. The build warns when they are missing
- [ ] **Say in the text what a silent clip shows**. `alt` names the clip, and does not replace what happens in it
:::

And once for the site: set [`languages`](./languages.md) when it is not in English. It decides how a screen reader pronounces the text.

## Try it yourself

Two minutes tell you more than a report. On one of your pages:

<Steps checkable>

1. Put the mouse away. Press :kbd[Tab] a few times, and open a link, search and a menu. You should always see where you are.
2. Make the text twice as large with :kbd[Mod++]. Nothing should fall off the screen.
3. Read only the headings. They should tell what the page is about.
4. Turn on the screen reader of your computer, and listen to one page: :kbd[Win+Ctrl+Enter] starts Narrator on Windows, and :kbd[Cmd+F5] VoiceOver on a Mac.

</Steps>

## What works from the start

- **Keyboard**: everything works with it. The first :kbd[Tab] offers a link past the menus, and :kbd[Escape] closes what is open.
- **No dragging needed**: the edge of the sidebar and a comparison also take a click or the arrow keys, and an open picture has buttons to zoom and move it.
- **Large text**: it can grow to 200%, and a page fits on a screen of 320 pixels. Only wide tables, code, formulas and diagrams scroll sideways, each in its own box.
- **Motion and contrast**: motion stops when the reader's device asks for less of it. More contrast and the high contrast mode of Windows work too.
- **Speech control**: the :kbd[/] key opens search, and that can get in the way. Readers turn it off by typing `>` in search and choosing "Turn off the / shortcut".

## When you change the looks

The default colours have enough contrast, in light and dark. An accent of your own is adjusted until text in it can be read. For other [style tokens](../reference/04-tokens.md), check this yourself:

| What | Contrast with what is behind it |
|---|---|
| Text | At least 4.5 to 1 |
| Lines around fields, and icons | At least 3 to 1 |

In a [component of your own](./components.md), use a real `<button>` or `<a>` for what can be clicked. Call `announce` when something changes that a reader cannot see.

## How it is tested

Every component has a page on which a browser looks for faults, on a computer and a phone, in light and dark. The tests also walk through each page with the keyboard. We went by hand through the criteria that need a person, and listened to the main parts with Orca, a screen reader for Linux. NVDA, JAWS and VoiceOver have not been tried yet.

Does something not work for you or your readers? Please [report it](https://github.com/Marten-Mrfc/pancakemd/issues).
