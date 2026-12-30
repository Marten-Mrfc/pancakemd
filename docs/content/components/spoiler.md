---
title: Spoiler
description: Hides a section until the reader decides to open it.
---

Use a spoiler for a step that most readers should skip, or for an answer they may want to find themselves. The card says what is inside, and `reason` says why it is hidden.

::::demo
:::spoiler[Remove the lock file yourself]{reason="Do this only when no other Git command is running. Two at the same time can damage the repository." button="Show the command" variant=warning}
```sh
rm .git/index.lock
```
:::
::::

A link to a heading inside opens the section, and so does the search of the browser. For text that is only long, use [details](./details.md), which takes one line.

## Options

| Option | What it does |
|---|---|
| `reason` | A sentence below the title that says why the section is hidden |
| `button` | Text on the button, "Show it" by default |
| `hide` | Text to close it again, "Hide again" by default |
| `variant` | `neutral`, `info`, `warning` or `danger` |
| `open` | Starts open |
| `#name` | An id for links, as in `:::spoiler[Title]{#name}` |
