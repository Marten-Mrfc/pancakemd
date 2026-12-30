---
title: Keys and commands
description: Keyboard keys and command chips inside a line of text.
---

Press :kbd[Ctrl+K] to search, or :kbd[Ctrl+K, Ctrl+S] to see all shortcuts. Run :cmd[lantern reload] after editing.

## Keys

| Written as | Shows |
|---|---|
| One key | :kbd[Enter] |
| Together | :kbd[Ctrl+Shift+P] |
| One after another | :kbd[G, D] |
| Named keys | :kbd[Cmd+Up], :kbd[Alt+Backspace], :kbd[Esc], :kbd[Tab] |

Press one of these combinations and it lights up on the page.

### The reader's own platform

`Mod` is ⌘ on a Mac and Ctrl elsewhere: :kbd[Mod+Shift+K]. With `{os}`, Ctrl and Alt change as well: :kbd[Ctrl+Alt+T]{os}.

## Command chips

A chip copies itself: :cmd[lantern status]. Without copying: :cmd[lantern --version]{nocopy}.

## Awkward cases

- A literal plus or comma: :kbd[Ctrl++] and :kbd[Ctrl+,]
- Many keys in one paragraph: :kbd[A] :kbd[B] :kbd[C] :kbd[D] :kbd[E] :kbd[F] :kbd[G] :kbd[H] :kbd[I] :kbd[J] :kbd[K] :kbd[L] :kbd[M] :kbd[N] :kbd[O] :kbd[P]
- A long command: :cmd[lantern schedule create --name "porch lights" --at sunset --offset -15m --repeat daily --until 2027-01-01 --notify ops@example.com]
- Quotes and brackets: :cmd[echo "<b>&amp;</b>"]

### A heading with :kbd[Ctrl+K] in it

The table of contents shows the keys as text.
