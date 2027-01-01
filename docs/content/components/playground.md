---
title: Playground
description: Code that readers change, with the result below it.
keywords: [live code, editor, sandbox, try it]
---

:::playground[A lamp]
```html
<button id="lamp" aria-pressed="false">Lamp</button>
```

```css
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

Put code blocks in `html`, `css` and `js` between `:::playground[Name]` and `:::`. Each language can be left out. A playground with only `js` shows what the script logs.

`{height=300}` sets the height of the result in pixels. The code runs apart from your site, so it cannot read or change your pages.
