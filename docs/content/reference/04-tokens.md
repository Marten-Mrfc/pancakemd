---
title: Tokens
description: CSS values that the whole theme uses.
keywords: [CSS variables, custom properties, colors]
---

Set a token in any style file in `components/`, and everything that uses it follows.

```css title="components/brand.css"
:root {
	--pc-accent: #0a7d5c;
	--pc-radius: 0px;
	--pc-content-width: 48rem;
}
```

For different values in the light and the dark theme, use `light-dark(light, dark)`.

## Colour

Start with `--pc-accent`. The text and background versions are calculated from it, so that they stay readable.

| Token | Used for |
|---|---|
| `--pc-accent` | Your colour |
| `--pc-accent-text` | Links, the mark of the current page, and other coloured text |
| `--pc-accent-solid` | Filled areas in your colour, such as the main button or a checked box |
| `--pc-accent-soft` | A light tint behind text |
| `--pc-on-accent` | Text on top of the accent colour |
| `--pc-bg` | The page |
| `--pc-surface` | Boxes on the page |
| `--pc-raised`, `--pc-overlay` | Cards, menus and dialogs |
| `--pc-inset` | Areas that look sunken, such as code in the dark theme |
| `--pc-strong` | Headings and bold text |
| `--pc-text` | Text to read |
| `--pc-muted`, `--pc-faint` | Text beside it, from quiet to quietest |
| `--pc-border`, `--pc-border-strong` | Lines |
| `--pc-highlight` | Marked text |
| `--pc-focus` | The ring around the element that has keyboard focus |

Asides, badges and marks use tones: `info`, `tip`, `success`, `warning`, `danger`, `note` and `special`. Each has three tokens, for example `--pc-tip`, `--pc-tip-text` and `--pc-tip-soft`.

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
