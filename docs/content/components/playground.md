---
title: Playground
description: HTML, CSS and JavaScript that readers can change, with the result below it.
seoTitle: "Live code playground in Markdown | PancakeMD"
seoDescription: "Let readers change HTML, CSS and JavaScript in your docs and see the result at once. Written as normal code blocks, and run apart from your site."
keywords: [live code, editor, sandbox, codepen, jsfiddle, try it, interactive, repl]
---

::::demo
:::playground[A lamp]
```html
<button id="lamp" aria-pressed="false">Lamp</button>
```

```css
#lamp {
  padding: 0.75rem 1.5rem;
}

#lamp[aria-pressed="true"] {
  background: gold;
  color: #222;
}
```

```js
const lamp = document.querySelector("#lamp");

lamp.addEventListener("click", () => {
  const isOn = lamp.getAttribute("aria-pressed") === "true";
  lamp.setAttribute("aria-pressed", String(!isOn));
});
```
:::
::::

Click the lamp. Then open the **CSS** tab, change `gold`, and click again.

## When to use it

Use a playground when readers learn by trying: a layout in CSS, a small function, an API of the browser. Keep it short, so that the line to change is easy to find, and say what to try.

| Your case | Use |
|---|---|
| Readers only copy the code | [Code block](./code-blocks.md) |
| The code runs on a server or in a terminal | [Code that stays right](./tested-code.md), which shows its output |
| A whole app | A link to [StackBlitz](https://stackblitz.com) or [CodeSandbox](https://codesandbox.io) |

## Only JavaScript

Every language can be left out. With only `js`, the result is what the script logs:

::::demo
:::playground[Count lamps]
```js
const lamps = ["porch", "garden", "attic"];

console.log(lamps.filter((name) => name.length > 5));
```
:::
::::

A script with an `import`, or with an `await` outside a function, runs as a module. So you can take a package from the web, such as `import confetti from "https://esm.sh/canvas-confetti"`.

## Options

| Option | What it does |
|---|---|
| A title between brackets | Name of the playground |
| `height=300` | Height of the result in pixels, from 40 to 2000. Default: 200, or 104 with only `js` |

## For every reader

- The code runs in a frame apart from your site, so it cannot read or change your pages.
- It starts when it comes near the screen, and again shortly after the last key.
- Without scripts it is a [code group](./code-groups.md), and the Markdown copy has the code blocks.

## Change its looks

The looks are in `Playground.css`. `npx pancakemd eject Playground` starts a stylesheet of your own.
