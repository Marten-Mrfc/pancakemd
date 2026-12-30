---
title: Math
description: Formulas in LaTeX, written as MathML while the site builds.
---

The light at distance $r$ is $E = \frac{I}{r^2}$, and Euler wrote $e^{i\pi} + 1 = 0$.

$$
x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
$$

## Kinds

### Sums, limits and integrals

$$
\sum_{i=0}^{n} x_i \qquad \lim_{x \to 0} \frac{\sin x}{x} = 1 \qquad \int_0^\infty e^{-x^2}\,\mathrm{d}x = \frac{\sqrt{\pi}}{2}
$$

### Matrices and cases

$$
\begin{pmatrix} a & b \\ c & d \end{pmatrix}
\qquad
f(x) = \begin{cases} 1 & x > 0 \\ 0 & \text{otherwise} \end{cases}
$$

### Aligned lines

$$
\begin{align}
(a + b)^2 &= (a + b)(a + b) \\
&= a^2 + 2ab + b^2
\end{align}
$$

### A number, a macro and a math block

$$
x \in \R \tag{1}
$$

```math
\vec{F} = m\vec{a}
```

## Awkward cases

### Money stays money

A lamp costs $5 and a hub costs $10. An escaped \$x\$ stays text.

### Very wide

$$
a_1 + a_2 + a_3 + a_4 + a_5 + a_6 + a_7 + a_8 + a_9 + a_{10} + a_{11} + a_{12} + a_{13} + a_{14} + a_{15} + a_{16} + a_{17} + a_{18} + a_{19} + a_{20} + a_{21} + a_{22}
$$

### Long, in running text

All lamps together give $E = \frac{I_1}{r_1^2} + \frac{I_2}{r_2^2} + \frac{I_3}{r_3^2} + \frac{I_4}{r_4^2} + \frac{I_5}{r_5^2} + \frac{I_6}{r_6^2}$ at the desk.

### In a table, a list and an aside

| Name | Formula |
|---|---|
| Area | $\pi r^2$ |

- A half is $\frac{1}{2}$, and $x_{i}$ and $y_{i}$ keep their underscores.

:::note
Light falls off with $r^2$.
:::

### With characters that mean something elsewhere

$a < b > c$, $x == y == z$, $\{a:b[c]\}$
