---
title: Quiz
description: A question with answers to choose from, and an explanation for each.
seoTitle: "Quiz in Markdown | PancakeMD"
seoDescription: "Write a multiple-choice question as a Markdown task list, with an explanation for each answer."
keywords: [question, test, exam, multiple choice, course, learning]
---

::::demo
:::quiz[A server answers with status 503. What should a client do?]
- [ ] Give up, because the address is wrong
  - That is what 404 says.
- [x] Try again later
  - The server is too busy or being repaired. A `Retry-After` header may say how long to wait.
- [ ] Sign in and send the request again
  - That is what 401 asks for.
:::
::::

It is a task list in which `[x]` marks the right answer.

## When to use it

Use a quiz in a course or a tutorial, right after the part that it is about. One good question makes people remember more than reading the part twice. Ask about something that readers need later, and give wrong answers that people really believe.

In a reference, or on a page where somebody is in a hurry, leave it out.

## How to write it

| You write | You get |
|---|---|
| `- [x]` more than once | Readers can tick several answers |
| Text nested below an answer | The explanation, shown once a reader checks that answer |
| Text above the list | Part of the question |
| Text below the list | An explanation of the whole answer |

A quiz without a right answer gives a warning.

## For every reader

"Show the answer" is there for readers who do not want to guess, and for those without scripts. Nothing is stored or sent. In the Markdown copy, a line says that the ticked answers are the right ones.


## Change its looks

The looks are in `Quiz.css`. `npx pancakemd eject Quiz` starts a stylesheet of your own.
