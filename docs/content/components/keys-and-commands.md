---
title: Keys and commands
description: Shortcuts drawn as keys, and commands that readers copy with a click.
seoTitle: "Keyboard shortcuts in Markdown | PancakeMD"
seoDescription: "Draw keyboard shortcuts as keys in Markdown, and show commands that readers copy with one click."
---

## Keys

:::demo
Press :kbd[Ctrl+K] to search, or :kbd[G, D] to go to the docs.
:::

Use `+` for keys pressed together and `,` for keys pressed one after another.

`Mod` is ⌘ on a Mac and Ctrl everywhere else: :kbd[Mod+S]. Add `{os}` to change Ctrl and Alt to the keys of the reader's own keyboard as well. A key lights up when the reader presses it.

## Commands

Run :cmd[git pull] to get the latest version. Click the command to copy it.

```md
Run :cmd[git pull] to get the latest version.
```

Add `{nocopy}` for a command that is only an example: `:cmd[git --version]{nocopy}`.
