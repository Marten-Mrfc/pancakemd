---
title: Try
description: Values that readers type once and find in every code block.
---

:::try[Your lamp]
- `YOUR_HOST`: Address of the lamp, such as `192.168.1.20`
- `YOUR_NAME`: Name of the lamp, such as `kitchen`
:::

Open port 8080 on `YOUR_HOST`, then run:

```bash
curl http://YOUR_HOST:8080/lamps/YOUR_NAME --data '{ "level": 40 }'
```

Or copy :cmd[ping YOUR_HOST] into a terminal.

```ts title="lamp.ts"
const lamp = await connect("YOUR_HOST", { name: "YOUR_NAME" });
const YOUR_HOSTNAME = "is another word and stays";
```

::::code-group
```js title="Node"
fetch("http://YOUR_HOST:8080");
```

```py title="Python"
requests.get("http://YOUR_HOST:8080")
```
::::

## Options

The title is optional, and so is the example.

## Awkward cases

A name in angle brackets, which highlighting cuts in pieces, and a second box with a name from the first:

:::try
- `<lamp-id>`: The number on the back of the lamp
- `YOUR_HOST`: The same address as above
:::

```bash
lantern pair <lamp-id> --host YOUR_HOST --a-long-line-to-show-that-code-scrolls-inside-the-box-on-a-phone
```
