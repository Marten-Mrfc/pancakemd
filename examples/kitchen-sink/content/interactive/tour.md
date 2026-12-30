---
title: Tour
description: A walk through one code block, a few lines at a time.
---

:::tour[How a lamp connects]
```ts title="connect.ts"
import { find, open } from "lantern";

export async function connect(name: string) {
	const lamps = await find({ seconds: 5 });
	const lamp = lamps.find((lamp) => lamp.name === name);
	if (!lamp) {
		throw new Error(`No lamp is called ${name}`);
	}

	const line = await open(lamp.address, {
		retries: 3,
		onLost: () => console.warn("The lamp is gone"),
	});

	await line.send({ level: 0 });
	await line.send({ level: 100, fade: 400 });

	return {
		name,
		set: (level: number) => line.send({ level }),
		close: () => line.close(),
	};
}
```

1. [4-5] **Find it.** Lamps answer within five seconds, so `find` waits that long.
2. [6-8] **Stop early.** A clear message here saves a search later.
3. [10-13] **Open a line.** It tries three times. `onLost` runs when the lamp loses power.

   Without `onLost` the line closes silently.
4. [15-16] **Say hello.** The lamp blinks once.
5. [18-22] **Give back only what is needed.** The caller never sees the address.
:::

## Awkward cases

One step, a step without lines, and a line that is longer than the screen:

:::tour
```json
{ "level": 40, "note": "A long line to show that code scrolls inside the box on a phone and not the page" }
```

1. [1] The whole file.
2. Nothing to point at, only words.
:::
