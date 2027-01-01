---
title: Code groups
description: The same code in several files, languages or versions, behind tabs.
seoTitle: "Code groups and npm, pnpm, yarn tabs | PancakeMD"
seoDescription: "Put code blocks behind tabs in Markdown, and turn one npm command into tabs for npm, pnpm, yarn and bun."
keywords: [code tabs, npm, pnpm, yarn, bun, package manager, languages, sdk]
---

::::demo
:::code-group
```ts title="lantern.config.ts"
export default { lamps: ["porch", "garden"] };
```

```yaml title="lantern.yml"
lamps:
  - porch
  - garden
```
:::
::::

The tabs take their names from the titles, or from the languages when there is no title.

## When to use one

Use a code group when a reader needs one of the blocks. When somebody needs all of them, such as a page and its stylesheet, put them below each other. For text and code together, use [tabs](./tabs.md).

## Package managers

Write the npm command once, in an `npm` block. Readers get it for npm, pnpm, yarn and bun, and their choice is remembered.

:::demo
```npm
npm install -D pancakemd
```
:::

## Many languages

With `picker` readers choose from a list, which has room for more languages than a row of tabs. Give groups the same `syncKey` to remember the choice on every page:

:::code-group[Turn on a lamp]{picker syncKey=example-language alternatives}
```sh title="curl"
curl -X POST https://lamps.example.com/porch/on
```

```js title="JavaScript"
await fetch("https://lamps.example.com/porch/on", { method: "POST" });
```

```python title="Python"
requests.post("https://lamps.example.com/porch/on")
```
:::

`````md
:::code-group[Turn on a lamp]{picker syncKey=example-language alternatives}
```sh title="curl"
curl -X POST https://lamps.example.com/porch/on
```

```js title="JavaScript"
await fetch("https://lamps.example.com/porch/on", { method: "POST" });
```
:::
`````

## Versions of the same code

Use `morph` when the tabs show the same code at different moments. Words that stay slide to their new place and new ones fade in, so readers see what changed. Try the tabs:

:::code-group[Versions]{morph}
```ts title="Before"
const porch = lights.get("porch");
porch.on();
porch.level = 60;
```

```ts title="With a schedule"
const porch = lights.get("porch");

schedule("sunset", () => {
	porch.on();
	porch.level = 60;
});
```

```ts title="For every lamp"
schedule("sunset", () => {
	for (const lamp of lights.all()) {
		lamp.on();
		lamp.level = 60;
	}
});
```
:::

`````md
:::code-group{morph}
```ts title="Before"
porch.on();
```

```ts title="After"
schedule("sunset", () => porch.on());
```
:::
`````

## Options

| Option | What it does |
|---|---|
| `[Label]` | Name of the group for screen readers |
| `{picker}` | A [list](#many-languages) instead of tabs |
| `{alternatives}` | The blocks say the same in different languages, so search and the Markdown copy take only the first |
| `{morph}` | Moves the code from one version to the [next](#versions-of-the-same-code) |
| `{syncKey=config}` | Groups with the same key switch together and remember the choice, also with [Tabs](./tabs.md) |

## Change its looks

The looks are in `CodeGroup.css`. `npx pancakemd eject CodeGroup` starts a stylesheet of your own.
