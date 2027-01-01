---
title: Terminal replay
description: A session in a terminal that types itself, made from plain text.
seoTitle: "Terminal replay from text | PancakeMD"
seoDescription: "Show a terminal session that types itself, made from plain text in Markdown. Readers can select, copy and search everything in it."
keywords: [asciinema, terminal recording, animation, cli, console, demo]
---

::::demo
:::replay[Start a branch]
```console
$ git switch --create fix-typo
Switched to a new branch 'fix-typo'
$ git commit --all --message "Fix a typo"
[fix-typo 3f2a91c] Fix a typo
 1 file changed, 1 insertion(+), 1 deletion(-)
```
:::
::::

There is no recording, only the text above. The commands are typed out, and their output follows. A line of output that ends in `…` takes a second, for a command that has to wait.

## When to use it

Use it to show how a program feels, for example on the first page of a command line tool. It is not for commands that readers have to copy: those belong in a [code block](./code-blocks.md#commands), where they stand still.

## Options

| Option | What it does |
|---|---|
| `speed=2` | Plays twice as fast |
| `autoplay=false` | Shows everything until the reader presses play |

## For every reader

It plays once, when it comes into view. All text can be selected, copied and searched. Readers without scripts, or who ask for less motion, see the whole session at once.

## Change its looks

The looks are in `Replay.css`. `npx pancakemd eject Replay` starts a stylesheet of your own.
