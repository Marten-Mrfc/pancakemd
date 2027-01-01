---
title: Text for some readers
description: Only the text for the system, plan or role of the reader.
seoTitle: "Conditional content in Markdown | PancakeMD"
seoDescription: "Show each reader only the text for their system, plan or role. Written in Markdown, remembered on every page, and readable without scripts."
keywords: [conditional content, personalise, audience, os, platform, variants, only]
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

The reader chooses once, and every page with the same name follows. [Tabs](./tabs.md) with `syncKey="os"` do too. For the name `os`, readers start on their own system.

## When to use it

Use it when one choice changes several parts of a page. Readers then see one short page that is about them.

| Your case | Use |
|---|---|
| Only one place differs | [Tabs](./tabs.md) |
| Nearly everything differs | A page for each |
| The advice depends on more than one answer | [Decision table](./decide.md) |

## Names of your own

`os` can be anything: `plan`, `role`, `version`. Use the same name in `::choose` and `:::only`:

```md
::choose[Your plan]{plan="Free, Team, Business"}

:::only{plan="Team, Business"}
You can add members under **Settings**.
:::
```

Put `::choose` at the top of the page, before the first text that depends on it. A link can make the choice too: `?plan=team` behind the address.

## For every reader

Without a `::choose` or tabs for the name on the page, and without scripts, all texts show. Each starts with a line that says who it is for. Give that line your own words with `label`:

```md
:::only{plan=business label="Business customers"}
```

:::warning[This does not keep anything secret]
All texts are in the page that is sent to the browser. For text that others may not read, see [Private site](../guide/private-site.md).
:::


## Change its looks

The looks are in `Choose.css`. `Only.css` has those of the texts. `npx pancakemd eject Choose` starts a stylesheet of your own.
