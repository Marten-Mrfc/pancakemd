---
title: Text for some readers
description: Shows each reader only the text for their system, plan or role.
---

::::demo
::choose[Your system]{os="Windows, macOS, Linux"}

:::only{os=windows}
Right-click the installer and choose **Run as administrator**.
:::

:::only{os="macOS, Linux"}
Open a terminal and run :cmd[sudo ./install.sh].
:::
::::

`os` is a name you make up, and it can be anything: `plan`, `role`, `version`. The choice is remembered, and works on every page with the same name. [Tabs](./tabs.md) with `syncKey="os"` follow it too, and a link can make the choice: `?os=linux`.

For the name `os`, readers start on their own system.

## Without a choice

When a page has no `::choose` and no tabs for the name, or when scripts are off, all texts show with a line that says who they are for. Give that line your own words with `label`: `:::only{plan=business label="Business customers"}`.

All texts are in the page that is sent to the browser. Use this to make a page shorter, not to keep something secret.
