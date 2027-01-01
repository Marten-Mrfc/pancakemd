---
title: Tokens
description: The colours, fonts, sizes and distances that the whole theme uses, to change in one place.
seoTitle: "CSS variables of the theme | PancakeMD"
seoDescription: "Every CSS variable of the PancakeMD theme: colours, fonts, sizes, widths and motion, with what each one is used for."
keywords: [CSS variables, custom properties, colors, palette, theme, dark mode, font size, width]
---

Set a token in any style file in `components/`, and everything that uses it follows.

```css title="components/brand.css"
:root {
	--pc-accent: #0a7d5c;
	--pc-radius: 0px;
	--pc-content-width: 48rem;
}
```

For different values in the light and the dark theme, use `light-dark(light, dark)`. [Styles](../guide/styles.md) shows what most sites change, and how to change one component only.

## Colour

Start with `--pc-accent`. The text and background versions are calculated from it, so that they stay readable.

| Token | Used for |
|---|---|
| :color[--pc-accent] | Your colour |
| :color[--pc-accent-text] | Links, the mark of the current page, and other coloured text |
| :color[--pc-accent-solid] | Filled areas in your colour, such as the main button or a checked box |
| :color[--pc-accent-soft] | A light tint behind text |
| :color[--pc-on-accent] | Text on top of the accent colour |
| :color[--pc-bg] | The page |
| :color[--pc-surface] | Boxes on the page |
| :color[--pc-raised] :color[--pc-overlay] | Cards, menus and dialogs |
| :color[--pc-inset] | Areas that look sunken, such as code in the dark theme |
| :color[--pc-strong] | Headings and bold text |
| :color[--pc-text] | Text to read |
| :color[--pc-muted] :color[--pc-faint] | Text beside it, from quiet to quietest |
| :color[--pc-border] :color[--pc-border-strong] | Lines |
| :color[--pc-highlight] | Marked text |
| :color[--pc-focus] | The ring around the element that has keyboard focus |

The samples show the values of this site, in the theme that you have on now. A click copies the name.

## Tones

Asides, badges and marks use tones. Each has three tokens: the colour itself, a version for text, and a soft one for behind the text.

| Tone | Colour | Text | Soft |
|---|---|---|---|
| info | :color[--pc-info] | :color[--pc-info-text] | :color[--pc-info-soft] |
| tip | :color[--pc-tip] | :color[--pc-tip-text] | :color[--pc-tip-soft] |
| success | :color[--pc-success] | :color[--pc-success-text] | :color[--pc-success-soft] |
| warning | :color[--pc-warning] | :color[--pc-warning-text] | :color[--pc-warning-soft] |
| danger | :color[--pc-danger] | :color[--pc-danger-text] | :color[--pc-danger-soft] |
| note | :color[--pc-note] | :color[--pc-note-text] | :color[--pc-note-soft] |
| special | :color[--pc-special] | :color[--pc-special-text] | :color[--pc-special-soft] |

## Type

| Token | Used for |
|---|---|
| `--pc-font` | Text |
| `--pc-font-heading` | Headings, the same as `--pc-font` unless you set it |
| `--pc-heading-weight` | How bold headings are |
| `--pc-font-mono` | Code and keys |
| `--pc-text-xs`, `-sm`, `-md`, `-lg`, `-xl`, `-2xl`, `-3xl`, `-4xl` | Sizes |
| `--pc-text-body` | Size of the text on a page |
| `--pc-leading` | Line height of text |

## Shape and space

| Token | Used for |
|---|---|
| `--pc-radius-s`, `--pc-radius`, `--pc-radius-l` | Rounded corners |
| `--pc-shadow-1`, `--pc-shadow-2`, `--pc-shadow-3` | Shadows, from low to high |
| `--pc-space-1` to `--pc-space-12` | Distances, in steps of 0.25rem |
| `--pc-content-width` | Width of the text |
| `--pc-sidebar-width`, `--pc-toc-width` | Width of the columns next to it |
| `--pc-page-width` | Width of all columns together. It is larger on screens wider than 110rem, like the three above |
| `--pc-header-height` | Height of the bar at the top |

## Motion

| Token | Used for |
|---|---|
| `--pc-fast` | Hover and press |
| `--pc-normal` | Opening, closing and moving |
| `--pc-slow` | Large areas |
| `--pc-ease`, `--pc-ease-out`, `--pc-spring` | Speed curves |

For readers who ask for less motion, the three durations become almost zero. Use them in your own styles and you get that for free.
