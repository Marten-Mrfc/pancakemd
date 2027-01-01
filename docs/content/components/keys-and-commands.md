---
title: Keys and commands
description: Shortcuts drawn as keys, and commands that readers copy with a click.
seoTitle: "Keyboard shortcuts in Markdown | PancakeMD"
seoDescription: "Draw keyboard shortcuts as keys in Markdown, and show commands that readers copy with one click."
keywords: [kbd, keyboard, shortcut, hotkey, copy, command, inline]
---

:::demo
Run :cmd[git pull], then press :kbd[Ctrl+R] to load the page again.
:::

## Keys

Write `+` between keys that are pressed together, and `,` between keys that come one after another. A key on the page lights up when the reader presses it.

| You write | You get | What it means |
|---|---|---|
| `:kbd[Ctrl+K]` | :kbd[Ctrl+K] | Together |
| `:kbd[G, D]` | :kbd[G, D] | One after another |
| `:kbd[Mod+S]` | :kbd[Mod+S] | ⌘ on a Mac, and Ctrl everywhere else |
| `:kbd[Ctrl+Alt+Del]{os}` | :kbd[Ctrl+Alt+Del]{os} | Ctrl and Alt become the keys of the reader's own keyboard |

## Commands

A click on the command copies it. Add `{nocopy}` for one that is only an example:

:::demo
Run :cmd[git status] to see what changed. Your version is in :cmd[git --version]{nocopy}.
:::

Use this for one short command in a sentence. For more than one, or for its output, use a [code block](./code-blocks.md#commands).

## Change their looks

The looks are in `Kbd.css` and `Cmd.css`. `npx pancakemd eject Kbd` starts a stylesheet of your own.
