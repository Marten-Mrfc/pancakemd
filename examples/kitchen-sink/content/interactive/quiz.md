---
title: Quiz
description: A task list as a question, where the ticked items are right.
---

:::quiz[What does a level of 40% mean?]{#level}
- [ ] The lamp uses 40 watts
  - The level is a share of the maximum, not a number of watts.
- [x] The lamp gives 40% of its full light
  - So a stronger bulb gives more light at the same level.
- [ ] The lamp is on 40% of the time
:::

## Options

With more than one right answer, readers can tick several. Text around the list stays, and what follows it belongs to the answer.

:::quiz[Which of these turn the lamp off?]
Think about the button *and* the app.

- [x] Press the button
- [x] Set the level to `0%`
- [ ] Set the fade to `0`

  The fade is the time a change takes. With `0` the lamp switches at once.
- [x] Pull the plug

Read more about [the wizard](./wizard.md).
:::

## Awkward cases

Answers with code, and a question that is only in the text:

:::quiz
Which file starts the lamp?

- [ ] This one:

  ```json title="lamp.json"
  { "level": 0, "note": "A long line to show that code scrolls inside the box on a phone" }
  ```
- [x] `lamp.ts`, a very long answer that goes on and on so that it needs more than one line on a phone
:::
