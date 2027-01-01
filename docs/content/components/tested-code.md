---
title: Code that stays right
description: Take code from real files, run your examples, and let TypeScript look at them.
seoTitle: "Test the code examples in your docs | PancakeMD"
seoDescription: "Keep code in documentation right: include it from real files, run the examples and compare their output in CI, and check types with TypeScript."
keywords: [test, doctest, run, snippet, include, embed, region, output, twoslash, types, ci, outdated]
searches: [test examples, include code]
---

Code in docs goes wrong without anybody noticing: a function gets another name, and the example keeps the old one. There are three ways to notice it. Use the first one that fits:

| Your case | Use |
|---|---|
| The code is in your repository already | [Show the real file](#code-from-files) |
| The example is short, and prints something | [Run it](#examples-that-run) |
| It is TypeScript or JavaScript that cannot run on its own | [Check its types](#types-on-hover) |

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

## Examples that run

Put `run` behind the language, and the result in `:::output` below it:

:::::demo
```js run
const lamps = ["porch", "garden"];
console.log(`${lamps.length} lamps`);
```

:::output
```text
2 lamps
```
:::
:::::

This runs every such block in your docs, and compares what it prints with the page:

```sh
npx pancakemd test
```

```ansi file="../_terminal/test.ansi" title="When something changed"
```

Readers see nothing of `run`. Plain text in `:::output` is compared too, and a picture or a table there is not. When the new output is right, `npx pancakemd test --update` writes it in the page. So at first you can leave `:::output` empty, and have it filled in.

The command stops with an error when something differs, so [let it run for every change](../guide/checking.md#on-every-pull-request). While `pancakemd dev` runs, press :kbd[T].

### A session in a terminal

In a block of `sh` with a `$` before the commands, each command that shows output is compared:

::::demo
```sh run
$ echo "porch: on" > lamps.txt
$ cat lamps.txt
porch: on
```
::::

Write `...` for what is different every time, such as `Done in ... ms`. On a line of its own it stands for any number of lines.

### Files and steps before the example

- Blocks of one page run in order, in the same empty folder. So a later one can use what an earlier one made. A server that one starts with `&` goes on for the next ones, and stops after the last.
- A block with a `title` is saved under that name. After `title="lamp.js"`, the next block can `import "./lamp.js"`. JSON, YAML and text with a title are only saved.
- Lines above `// ---cut---` or `# ---cut---` run, and readers do not see them.
- `run=fails` is for an example of a mistake. Then it has to fail.
- `$PROJECT` is the folder of your project, and your `node_modules` can be used.

### Which languages

JavaScript, TypeScript, Python, Ruby, PHP, Go, Perl, Lua, R, Elixir, PowerShell and the shells `sh`, `zsh` and `fish`. They run with what is installed on the computer. For another one, give the command:

```ts title="pancakemd.config.ts"
export default defineConfig({
	code: { run: { rust: "rust-script {file}" } },
});
```

:::warning[It runs on your computer]
The code can do what you can do there. Only run docs of people you trust, and keep commands that change a server out of it.
:::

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

## Show a result

`:::output` below a code block shows what the code gives. It takes text, pictures, tables and more code. `:::output[After the first run]` gives it a name of its own for screen readers.

::::demo
```python run
print(sum([3, 5, 8]))
```

:::output
```text
16
```
:::
::::

A [Jupyter notebook](../guide/any-folder.md#jupyter-notebooks) gets these results by itself.
