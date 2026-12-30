---
title: Compare
description: Two images or code blocks on top of each other, with a handle between them.
---

Drag anywhere on the image, or use the arrow keys.

:::compare[Light|Dark]
![Control panel in light colours](../images/panel.png)
![Control panel in dark colours](../images/panel-dark.png)
:::

## Options

From top to bottom, starting at 30 percent.

:::compare[Morning|Evening]{start=30 orientation=vertical}
![Control panel in light colours](../images/panel.png)
![Control panel in dark colours](../images/panel-dark.png)
:::

The handle follows the mouse without a click.

:::compare{hover}
![Control panel in light colours](../images/panel.png)
![Control panel in dark colours](../images/panel-dark.png)
:::

## Awkward cases

Code works too. Only the handle can be dragged, so the text can still be selected.

:::compare[Version 1|Version 2, which has a much longer name than fits]
```json
{
  "level": 80,
  "fade": 400
}
```

```json
{
  "light": { "level": 80, "fade": "400ms" },
  "schedule": []
}
```
:::
