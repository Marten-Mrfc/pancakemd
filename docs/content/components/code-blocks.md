---
title: Code blocks
description: Colours, marked lines, file names, notes and diffs, all from a normal Markdown code block.
seoTitle: "Markdown code blocks with highlighting | PancakeMD"
seoDescription: "Syntax highlighting, line numbers, marked lines, diffs, file names and code taken from a real file, all from a normal Markdown code block."
keywords: [syntax highlighting, highlight a line, line numbers, diff, annotate, theme, terminal]
searches: [code highlighting, line numbers]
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

Write the language behind the first three backticks, and then the options. This block has a file name, a marked line with a label, and a marked text. Readers copy the whole block with the button at the top.

## When to use something else

| Your case | Use |
|---|---|
| The same in several languages or files | [Code groups](./code-groups.md) |
| A long block that needs an explanation | [Code tour](./tour.md) |
| Code that has to keep working | [Code that stays right](./tested-code.md) |
| A command with a name or address of the reader | [Fill-in values](./try.md) |
| Output of a server | [Logs](./logs.md) |
| A session in a terminal | [Terminal replay](./replay.md) |

## Options

Lines count from 1, and a range is written as `4-6`.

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
| `file="../src/cart.ts"` | Takes the code from [a real file](./tested-code.md#code-from-files) |
| `run` | [Runs the code](./tested-code.md#examples-that-run) with `pancakemd test` |
| `types` | Shows [the type of a name](./tested-code.md#types-on-hover) when readers point at it |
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

## Editor themes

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

For frames, corners and spacing, `npx pancakemd eject Code` starts a stylesheet of your own.
