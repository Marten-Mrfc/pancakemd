---
title: Code blocks
description: How to show code, mark lines in it, and take it from a file.
seoTitle: "Markdown code blocks with highlighting | PancakeMD"
seoDescription: "Syntax highlighting, line numbers, marked lines, diffs, file names and code taken from a real file, all from a normal Markdown code block."
keywords: [syntax highlighting, highlight a line, line numbers]
---

:::demo
```ts title="src/cart.ts" {"Whole cents only":6} ins="percent = 10"
interface Cart {
	total: number;
}

export function discount(cart: Cart, percent = 10): Cart {
	return { ...cart, total: Math.round(cart.total * (1 - percent / 100)) };
}
```
:::

## Options

Write options after the language. Lines count from 1, and a range is written as `4-6`.

| Option | What it does |
|---|---|
| `title="cart.ts"` | File name above the code |
| `{2,4-6}` | Marks lines |
| `{"Step 1":3-5}` | Marks lines and puts a label above them |
| `ins={4}` `del={3}` | Shows lines as added or removed |
| `"text"` `/pattern/` | Marks text. Also `ins="text"` and `del="text"` |
| `focus={3-4}` | Greys out the other lines until the reader points at the block |
| `collapse={5-20}` | Folds lines away |
| `showLineNumbers` | Numbers the lines. `startLine=10` starts at 10 |
| `wrap` | Wraps long lines and keeps their indentation. Markdown wraps by itself; `wrap=false` turns that off |
| `types` | Shows [the type of a name](#types-on-hover) when readers point at it |
| `lang="ts"` | The language inside a `diff` block |
| `frame="terminal"` | Treats the block as a terminal. `frame="code"` does the opposite |

Long lines scroll sideways. Next to the copy button, readers then find one that wraps them.

Coming from another tool? `filename="cart.ts"` and `highlight="2,4-6"` do the same as `title` and `{2,4-6}`.

The build warns when a mark points at a line or a text that is not in the block.

## Diffs

Start lines with `+` and `-`, and name the language to keep the colours. The copy button leaves out the removed lines.

:::demo
```diff lang="ts"
  export const defaults = {
-   timeout: 30_000,
+   timeout: 10_000,
  };
```
:::

## Commands

Blocks in `sh`, `powershell` and similar languages are terminals. When lines start with a prompt such as `$`, the other lines are output, and copying takes the commands only.

:::demo
```sh
$ git switch -c new-prices
Switched to a new branch 'new-prices'
$ git push -u origin new-prices
```
:::

## Colours of a terminal

Give a block the language `ansi` to show what a program printed in its own colours. They become those of your theme, so they can be read in light and dark. Copying, search and the Markdown copy get plain text.

````md
```ansi file="./build.txt"
```
````

```ansi file="../_terminal/build.ansi" title="pancakemd build"
```

To save the output with its colours, tell the program that it writes to a terminal. For many that is `FORCE_COLOR=1`, as in `FORCE_COLOR=1 npx pancakemd build > build.txt`.

## Results

`:::output` below a code block shows what the code gives. It takes text, pictures, tables and more code. `:::output[After the first run]` gives it a name of its own for screen readers.

::::demo
```python
print(sum([3, 5, 8]))
```

:::output
```text
16
```
:::
::::

A [Jupyter notebook](../guide/18-any-folder.md#jupyter-notebooks) gets these results by itself.

## Code from files

With `file`, the block shows the code of a real file, for example one that your tests run. The dev server updates the page when that file changes.

````md
```ts file="../../examples/cart.ts"
```
````

The path starts at the page, or at the content folder when it begins with `/`. It may leave the content folder, but not the repository. Take a part of the file with something after `#`:

| Address | What it takes |
|---|---|
| `cart.ts#L4-L9` | Lines 4 to 9 |
| `cart.ts#discount` | The region `discount`, between a comment with `#region discount` and one with `#endregion` |

Line numbers shift when someone edits the file; a region does not. The build stops when the file or the region is gone.

## Notes

End a line with a comment that has only a number, and write a numbered list below the block. Point at a number, or at its note, to see which lines belong to it.

:::demo
```ts title="porch.ts"
const lamp = lights.get("porch"); // (1)

lamp.on("motion", () => {
	lamp.fade(100, "2s"); // (2)
});
```

1. A lamp that does not exist gives an error with the names that do.
2. The second value is the time it takes.
:::

The numbers are not copied. Any comment style works, such as `# (1)` or `<!-- (1) -->`.

## Types on hover

With `types`, readers see what TypeScript knows about a name: they point at it, tap it, or go along the names with the arrow keys. Comments from the code come along.

:::demo
```ts types title="porch.ts"
interface Lamp {
	/** From 0 to 100. */
	level: number;
}
/**
 * Fades a lamp to another level.
 *
 * @param to The level at the end.
 */
declare function fade(lamp: Lamp, to: number): Promise<number>;
declare const lamps: Map<string, Lamp>;
// ---cut---
const porch = lamps.get("porch");

if (porch) {
	const before = await fade(porch, 80);
}
```
:::

It needs TypeScript 7 or newer in your project. The build uses it, and it does not reach your readers:

```npm
npm install -D typescript@latest
```

It works for `ts`, `tsx`, `js` and `jsx`. JSX also needs the types of your library, such as `@types/react`. Each block stands on its own, so import what it uses. Packages come from your `node_modules`, and settings from your `tsconfig.json` if you have one. Lines above `// ---cut---` count for TypeScript, but readers do not see them.

The build warns about a mistake in such a block, so an example that no longer fits your library does not go unnoticed. Is the mistake on purpose? Put `// @ts-expect-error` above the line. Code from a file gets types too, but no warnings. After you change types in another file, restart the dev server to see them.

## Inline code

:::demo
Put the language behind inline code to colour it: `const level = 80`{lang=ts}.
:::

## Links from code

Tell the config which page explains a name, and that name becomes a link in code blocks and inline code:

```ts title="pancakemd.config.ts"
export default defineConfig({
	code: {
		links: {
			createLamp: "reference/lamps.md#createlamp",
			Response: "https://developer.mozilla.org/docs/Web/API/Response",
		},
	},
});
```

Paths start at the content folder. The build warns when the page or heading is gone. In a block only the first use of a name is a link, and strings and comments stay as they are.

## Colours

Pick an editor theme for light pages, for dark pages, or for both:

```ts title="pancakemd.config.ts"
export default defineConfig({
	code: { light: "github-light", dark: "github-dark" },
});
```

A dark theme under `light` gives dark code on a light page. For a theme of your own, give the path of a VS Code theme, such as `dark: "./lantern-theme.json"`. PancakeMD takes one colour per kind of word from the theme and makes it stronger where it would be hard to read.

:::details[All theme names]
`andromeeda`, `aurora-x`, `ayu-dark`, `ayu-light`, `ayu-mirage`, `catppuccin-frappe`, `catppuccin-latte`, `catppuccin-macchiato`, `catppuccin-mocha`, `dark-plus`, `dracula`, `dracula-soft`, `everforest-dark`, `everforest-light`, `github-dark`, `github-dark-default`, `github-dark-dimmed`, `github-dark-high-contrast`, `github-light`, `github-light-default`, `github-light-high-contrast`, `gruvbox-dark-hard`, `gruvbox-dark-medium`, `gruvbox-dark-soft`, `gruvbox-light-hard`, `gruvbox-light-medium`, `gruvbox-light-soft`, `horizon`, `horizon-bright`, `houston`, `kanagawa-dragon`, `kanagawa-lotus`, `kanagawa-wave`, `laserwave`, `light-plus`, `material-theme`, `material-theme-darker`, `material-theme-lighter`, `material-theme-ocean`, `material-theme-palenight`, `min-dark`, `min-light`, `monokai`, `night-owl`, `night-owl-light`, `nord`, `one-dark-pro`, `one-light`, `plastic`, `poimandres`, `red`, `rose-pine`, `rose-pine-dawn`, `rose-pine-moon`, `slack-dark`, `slack-ochin`, `snazzy-light`, `solarized-dark`, `solarized-light`, `synthwave-84`, `tokyo-night`, `vesper`, `vitesse-black`, `vitesse-dark`, `vitesse-light`
:::

Every colour is also a token that you can set in your own stylesheet:

```css title="components/brand.css"
:root {
	--pc-code-bg: light-dark(#eff4f3, #111a19);
	--pc-code-keyword: light-dark(#8b2f6b, #f0a3d0);
	--pc-code-string: light-dark(#2b6b3f, #9bdcae);
}
```

The tokens are `--pc-code-bg`, `-text`, `-comment`, `-punctuation`, `-keyword`, `-string`, `-constant`, `-function`, `-type`, `-property`, `-attribute` and `-error`.
