---
title: Code groups
description: Code blocks behind tabs, and install commands for every package manager.
---

:::code-group
```ts title="lantern.config.ts"
export default { lamps: ["porch", "garden"] };
```

```yaml title="lantern.yml"
lamps:
  - porch
  - garden
```

```toml title="lantern.toml"
lamps = ["porch", "garden"]
```
:::

## Options

### Package managers

Write the npm command once.

````md
```npm
npm install -D lantern
```
````

```npm
npm install -D lantern
```

```npm
npm create lantern@latest my-lights -- --template porch
cd my-lights && npm run dev
```

### Remember the choice

:::code-group{syncKey=language}
```js
lights.on("porch");
```

```py
lights.on("porch")
```
:::

:::code-group{syncKey=language}
```js
lights.off("porch");
```

```py
lights.off("porch")
```
:::

### Versions of the same code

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

## Awkward cases

### One block

:::code-group
```sh
lantern status
```
:::

### Many tabs

:::code-group
```sh title="A tab with quite a long name"
one
```
```sh title="Another long tab name"
two
```
```sh title="Yet another long tab name"
three
```
```sh title="The last long tab name"
four
```
:::
