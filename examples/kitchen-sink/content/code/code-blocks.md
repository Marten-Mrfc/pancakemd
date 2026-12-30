---
title: Code blocks
description: Highlighted code with a title, marks, folds, prompts and a copy button.
---

```ts title="src/lamp.ts"
interface Lamp {
	id: string;
	level: number;
}

export function dim(lamp: Lamp, by = 10): Lamp {
	return { ...lamp, level: Math.max(0, lamp.level - by) };
}
```

## Options

### Marked lines

````md
```yaml title="lantern.yml" {2} ins={4} del={3}
````

```yaml title="lantern.yml" {2} ins={4} del={3}
server:
  port: 8080
  host: 0.0.0.0
  hostname: lights.example.com
```

### Labels on marked lines

````md
```ts {"1. Find the lamp":2} {"2. Dim it, then save the result":3-4}
````

```ts {"1. Find the lamp":2} {"2. Dim it, then save the result":3-4}
export async function goodnight(id: string) {
	const lamp = await store.find(id);
	const dimmed = dim(lamp, 80);
	await store.save(dimmed);
}
```

### Marked text

````md
```js "lamp" ins="on()" del=/off\(\w*\)/
````

```js "lamp" ins="on()" del=/off\(\w*\)/
const lamp = lights.get("porch");
lamp.on();
lamp.off(now);
```

### Diff

Add `lang` to colour the code inside a diff. The copy button leaves out removed lines.

````md
```diff lang="ts"
````

```diff lang="ts"
  export const defaults = {
-   level: 80,
+   level: 60,
+   fade: "2s",
  };
```

```diff
--- a/lantern.toml
+++ b/lantern.toml
@@ -1,2 +1,2 @@
 name = "porch"
-level = 80
+level = 60
```

### Line numbers

```rust showLineNumbers {2}
fn main() {
    let lamp = Lamp::new("porch");
    println!("{lamp:?}");
}
```

```py startLine=98
def sunset(day: date) -> time:
    """When the porch light goes on."""
    return almanac[day.isoformat()]
```

### Folded lines

````md
```json collapse={3-9}
````

```json title="schedule.json" collapse={3-9} showLineNumbers
{
  "name": "porch",
  "days": {
    "monday": ["18:00", "23:00"],
    "tuesday": ["18:00", "23:00"],
    "wednesday": ["18:00", "23:00"],
    "thursday": ["18:00", "23:00"],
    "friday": ["18:00", "01:00"]
  },
  "enabled": true
}
```

### Focus

The other lines get their colours back when you point at the block.

```css focus={3-4}
.lamp {
	display: grid;
	background: oklch(0.9 0.12 90);
	transition: background-color 200ms ease-out;
	border-radius: 50%;
}
```

### Wrapped lines

```json wrap
{
  "description": "A long description that would otherwise run off the side of the page, with its indentation kept on the lines that follow."
}
```

### Commands

One command gets a prompt. In a session, copying takes the commands and leaves the output.

```sh
lantern schedule list
```

```console title="Terminal"
$ lantern add porch \
    --level 60
Added porch
$ lantern status
porch   on   60%
garden  off
```

```powershell
PS C:\lantern> Get-Lamp -Name porch
porch is on
```

### Result

```python
print(sum([3, 5, 8]))
```

:::output[After the first run]
```text
16
```
:::

## Awkward cases

### No language

```
plain text, <b>not bold</b> & "quoted"
```

### Unknown language

```lanternscript
when sunset then porch.on
```

### Long lines

```sh
lantern schedule create --name "porch lights" --at sunset --offset -15m --repeat daily --until 2027-01-01 --notify ops@example.com --region eu-west --dry-run
```

### Tabs, empty lines and Unicode

```py
def greet(name: str) -> str:

	return f"Héllo, {name} 👋 — 你好"
```

### Tabs next to line numbers

```ts showLineNumbers
function dim(lamp: Lamp) {
	if (lamp.on) {
		lamp.level = 40;
	}
}
```

### Empty block

```js
```

### One very long title

```json title="packages/lantern/src/config/defaults/production/regions/eu-west/schedules.generated.json"
{ "enabled": true }
```

### Everything at once

```diff lang="ts" title="lamp.ts" startLine=98 {"Note":1} "level" collapse={5-7} wrap
  const lamp = lights.get("porch");
- lamp.level = 80;
+ lamp.level = 60;

  // one
  // two
  // three
  lamp.save();
```

### Code from files

```ts file="./bulb.example.ts"
```

```ts file="./bulb.example.ts#dim" title="Only the dim region"
```

```ts file="./bulb.example.ts#L1-L4" title="Only lines 1 to 4"
```

### Notes on code

```ts title="porch.ts"
const lamp = lights.get("porch"); // (1)

lamp.on("motion", () => { // (2)
	lamp.glow(100, "2s"); // (3)
});
```

1. A lamp that does not exist gives an error with the names that do.
2. Runs once per visit, not once per step.
3. The second value is the time it takes.

### Inline code

Colours for `const level = lights.get("porch").level`{lang=ts} and `.lamp { color: red }`{:css}, plain for `const level = 1`. A long one breaks at the edge of the screen: `packages/lantern/src/config/defaults/production/regions/eu-west/schedules.generated.json`.

### Links from code

`createLamp()` has its own page, and so it has in a block:

```ts
import { createLamp } from "lantern";

const porch = createLamp({ level: 80 });
const garden = createLamp({ level: 40 });
```

### Inside a list and an aside

1. Install it:

   ```sh
   npm install lantern
   ```

2. Turn it on.

:::tip[Shortcut]
```ts
lights.all().on();
```
:::
