---
title: Types on hover
description: What TypeScript knows about the names in a code block.
---

Point at a name, tap it, or press Tab and use the arrow keys.

```ts types title="porch.ts" {6}
interface Lamp {
	/** Shown in the app. */
	name: string;
	/** From 0 to 100. */
	level: number;
}
/**
 * Fades a lamp to another level.
 *
 * @param lamp The lamp to change.
 * @param to The level at the end, from `0` to `100`.
 * @returns The level the lamp had before.
 */
declare function fade(lamp: Lamp, to: number, options?: { seconds: number }): Promise<number>;
/** @deprecated Use `fade` instead. */
declare function dim(lamp: Lamp): void;
declare const lamps: Map<string, Lamp>;
// ---cut---
const porch = lamps.get("porch");

if (porch && porch.level < 50) {
	const before = await fade(porch, 80, { seconds: 2 }); // (1)
	console.log(`${porch.name} was at ${before}%`);
	dim(porch);
}
```

1. The note still works.

## From a file

```ts types file="./bulb.example.ts"
```

```ts types file="./bulb.example.ts#dim" title="Only the dim region"
```

## JavaScript, folds and long lines

```js types showLineNumbers collapse={2-4}
const levels = [10, 40, 80];
const total = levels.reduce((sum, level) => sum + level, 0);
const highest = Math.max(...levels);
const names = levels.map(String);
const report = { total, highest, average: total / levels.length, names, text: `${levels.length} lamps, ${highest}% at most` };
```

## A type of many lines

```ts types
const settings = {
	name: "Porch",
	levels: { morning: 40, evening: 80, night: 5 },
	rules: [{ when: "motion", then: (level: number) => level * 2 }],
};
```

## A mistake on purpose

```ts types
const lamp = { level: 40 };
// @ts-expect-error
lamp.colour = "red";
```
