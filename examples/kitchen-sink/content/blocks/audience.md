---
title: Audience
description: One switch for the page, and text for only some readers.
---

::choose[Your system]{os="Windows, macOS, Linux"}

:::only{os=windows}
Right-click the installer and choose **Run as administrator**.
:::

:::only{os="macOS, Linux"}
Open a terminal and run :cmd[sudo lantern install].
:::

Lantern starts by itself after that.

## Awkward cases

### Without a switch

:::only{plan=business}
There is no choice for `plan` on this page, so this shows with its label.
:::
