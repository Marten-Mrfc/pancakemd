---
title: Math
description: How to write formulas in LaTeX, number them and choose their font.
seoTitle: "LaTeX math in Markdown | PancakeMD"
seoDescription: "Write formulas in LaTeX between dollar signs. The build turns them into MathML, which browsers show without a script."
---

Formulas are off until you turn them on in the config, because most sites use the dollar sign for prices:

```ts title="pancakemd.config.ts"
export default defineConfig({
	math: true,
});
```

Then write LaTeX between dollar signs:

```md
The light at distance $r$ is $E = \frac{I}{r^2}$.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$
```

The light at distance $r$ is $E = \frac{I}{r^2}$.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

A `math` code block does the same as `$$`. With formulas on, amounts such as $5 and $10 stay text, because a formula has no space before its last dollar sign. Write `\$` where one is still read as a formula, such as an amount before code with a dollar sign in it.

The build turns formulas into MathML, which browsers show without a script. The LaTeX stays in the page for screen readers and for copying. A mistake gives a warning with the reason, and the page shows the source.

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
