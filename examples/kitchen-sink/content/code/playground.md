---
title: Playground
description: Code that the reader changes, with what it does below it.
---

:::playground[A lamp]
```html
<button id="lamp" aria-pressed="false">Lamp</button>
```

```css
#lamp {
  padding: 12px 20px;
  border: 1px solid;
  border-radius: 8px;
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

## Options

With a height of its own, and only HTML.

:::playground[Hello]{height=90}
```html title="hello.html"
<h2 style="margin: 0">Hello</h2>
```
:::

A script without a page shows what it logs.

:::playground
```js
const lamps = [{ name: "porch", level: 80 }, { name: "attic", level: 5 }];

console.log(lamps.filter(({ level }) => level > 10));
console.warn("attic is nearly off");
```
:::

## Awkward cases

A mistake in the code is shown, and a long line scrolls.

:::playground
```js
const text = "A very long line of code that does not fit in the width of the page, so that the reader has to scroll to see where it ends, which is here";
console.log("</script> in a text", text.length, [1, 2, 3], undefined, new Map([["a", 1]]));
lamps.turnOn();
```
:::
