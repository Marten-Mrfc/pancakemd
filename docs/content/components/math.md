---
title: Math
description: Formulas in LaTeX, drawn by the build and shown without a script.
seoTitle: "LaTeX math in Markdown | PancakeMD"
seoDescription: "Write formulas in LaTeX between dollar signs. The build turns them into MathML, which browsers show without a script."
keywords: [latex, katex, mathjax, mathml, equation, formula, tex]
searches: [latex, formula]
---

::::demo
The light at distance $r$ is $E = \frac{I}{r^2}$.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
::::

## Turn it on

Formulas are off at first, because many sites use the dollar sign for prices:

```ts title="pancakemd.config.ts"
export default defineConfig({
	math: true,
});
```

Then write LaTeX between dollar signs: one on each side inside a sentence, and two for a formula on a line of its own. A `math` code block does the same as `$$`.

Amounts such as $5 and $10 stay text. Write `\$` where one is still read as a formula, such as an amount before code with a dollar sign in it.

A mistake in a formula gives a warning with the reason, and the page shows the source.

## For every reader

The build turns formulas into MathML, which browsers show without a script. The LaTeX stays in the page for screen readers and for copying, and in the Markdown copy for assistants.

## Your own commands

```ts title="pancakemd.config.ts"
export default defineConfig({
	math: { macros: { R: "\\mathbb{R}", norm: "\\left\\lVert #1 \\right\\rVert" } },
});
```

Now `$\R$` and `$\norm{x}$` work on every page.

## Numbers

Number a formula with `\tag{1}`:

$$
E = \frac{I}{r^2} \tag{1}
$$

## Font

Formulas use the maths font of the reader's computer: Cambria Math on Windows, STIX Two Math on a Mac. A computer without one, such as some Linux and Android devices, still shows every formula, but tall brackets stay small. To give everyone the same one, add a font with maths support to your own stylesheet:

```css title="components/math.css"
@font-face {
	font-family: "Libertinus Math";
	src: url("/fonts/LibertinusMath-Regular.woff2") format("woff2");
}

math {
	font-family: "Libertinus Math", math;
}
```
