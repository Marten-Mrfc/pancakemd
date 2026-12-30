---
title: Colours and styles
description: Set the colour of the site, or change any detail with CSS.
seoTitle: "Custom colours, fonts and CSS | PancakeMD"
seoDescription: "Set the colour of your documentation site in one line, or change any detail of the theme with your own CSS."
keywords: [color, theme, font, dark mode, branding]
---

Every `.css` file in `components/` is added to the site. Any name in lower case works.

## Your colour

The colour marks the page the reader is on, links and the main button. One line in `components/brand.css`, `:root { --pc-accent: #0a7d5c }`, changes it everywhere:

<Accent />

Any colour works. PancakeMD makes a darker or lighter version for text where it would be hard to read, and tints for backgrounds.

For a different colour in the dark theme:

```css
:root {
	--pc-accent: light-dark(#0a7d5c, #4fd6a8);
}
```

The [list of tokens](../reference/04-tokens.md) has the other values you can set: fonts, surfaces, corners, widths and motion.

## Another look

Besides the default there is one other look, which needs one line in the config:

```ts title="pancakemd.config.ts"
export default defineConfig({
	look: "print",
});
```

`"print"` has serif headings, red links, black on white and square corners. It only sets [tokens](../reference/04-tokens.md), so your colour and styles work on top of it.

## One component

A file with the name of a component is the natural place for its styles:

```css title="components/Aside.css"
.pc-aside {
	border-radius: 0;
}
```

The styles of the theme are in cascade layers and yours are not, so a plain class of yours wins from any selector of the theme. You do not need `!important`.

## Your own font

Put the file in `content`, and use its address on the site:

```css title="components/brand.css"
@font-face {
	font-family: "Body";
	src: url("/fonts/body.woff2") format("woff2");
	font-display: swap;
}

:root {
	--pc-font: "Body", system-ui, sans-serif;
}
```

Here the file is `content/fonts/body.woff2`. To keep the font with the styles instead, put it in `components/fonts/` and write `url("./fonts/body.woff2")`.

## Moving between pages

A new page fades in over the old one, while the header and the sidebar stay where they are. In Chrome this happens [without loading a new document](./07-scripts.md#when-the-reader-goes-to-another-page). Readers who ask their system for less motion do not see it. To turn it off for everyone:

```css title="components/motion.css"
@view-transition {
	navigation: none;
}
```
