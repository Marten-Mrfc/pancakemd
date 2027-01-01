---
title: Colours and styles
description: Set the colour of the site in one line, or change any detail with CSS.
seoTitle: "Custom colours, fonts and CSS | PancakeMD"
seoDescription: "Set the colour of your documentation site in one line, or change any detail of the theme with your own CSS."
keywords: [color, theme, font, dark mode, branding, css, tokens, look]
searches: [dark mode, font, change color]
---

Make a folder `components/` next to `content/`, and put a `.css` file in it. Any name in lower case works. This is enough to make a site yours:

```css title="components/brand.css"
:root {
	--pc-accent: #0a7d5c;
}
```

## Your colour

Pick one, and this whole page follows:

<Accent />

Any colour works. Where text in it would be hard to read, PancakeMD makes a darker or lighter version, and it makes the tints for backgrounds too. For another colour in the dark theme, name both:

```css
:root {
	--pc-accent: light-dark(#0a7d5c, #4fd6a8);
}
```

## Other values

`--pc-accent` is a [style token](../glossary/style-token.md): a value that the whole theme uses. These change the most:

| Token | What it changes |
|---|---|
| `--pc-font`, `--pc-font-heading` | The fonts |
| `--pc-radius`, `--pc-radius-l` | How round corners are. `0` makes everything square |
| `--pc-bg` | The colour of the page |
| `--pc-content-width` | The width of the text |

All of them are on [the list of tokens](../reference/04-tokens.md).

## Your own font

Put the file in `components/fonts/`, next to the styles that use it:

```css title="components/brand.css"
@font-face {
	font-family: "Body";
	src: url("./fonts/body.woff2") format("woff2");
	font-display: swap;
}

:root {
	--pc-font: "Body", system-ui, sans-serif;
}
```

## Another look

There is one other look, with serif headings, red links, black on white and square corners. Drag the line:

:::compare[Default|Print]{start=60}
![A page in the default look, with a grey sidebar](../images/parts.png)
![The same page in the print look, with serif headings and red links](../images/look-print.png)
:::

```ts title="pancakemd.config.ts"
export default defineConfig({
	look: "print",
});
```

It only sets tokens, so your own colour and styles work on top of it.

## One component

Name the file after the component, so that you find it back:

```css title="components/Aside.css"
.pc-aside {
	border-radius: 0;
}
```

To see the names of the classes, let PancakeMD write the file:

```sh
npx pancakemd eject Aside --css
```

Your styles always win from those of the theme, because the theme is in [cascade layers](https://developer.mozilla.org/docs/Web/CSS/@layer) and your files are not. A plain class is enough, and you never need `!important`.

## When the page changes

A new page fades in over the old one, while the header and the sidebar stay where they are. Readers who ask their system for less motion do not see it. To turn it off for everyone:

```css title="components/motion.css"
@view-transition {
	navigation: none;
}
```

In your own styles, use the durations of the theme, such as `transition: color var(--pc-fast)`. They become almost zero for those readers, so you get that for free.

## Next

- Your logo, links and a footer? [Header, footer and logo](./header-footer.md)
- CSS cannot do it? [Change a component](./components.md)
- The same look on more sites? [Share a theme](./sharing.md)
