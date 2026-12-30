---
title: Quiz
description: A multiple-choice question, with an explanation for each answer.
seoTitle: "Quiz in Markdown | PancakeMD"
seoDescription: "Write a multiple-choice question as a Markdown task list, with an explanation for each answer."
---

::::demo
:::quiz[A server answers with status 503. What should a client do?]
- [ ] Give up, because the address is wrong
  - That is what 404 says.
- [x] Try again later
  - The server is too busy or being repaired. A `Retry-After` header may say how long to wait.
- [ ] Log in and send the request again
  - That is what 401 asks for.
:::
::::

It is a task list in which `[x]` marks the right answers. With more than one, readers can tick several. A quiz without a right answer is reported during the build.

Text nested below an answer explains it, and appears once a reader checks that answer. Text above the list belongs to the question, and text below it to the answer as a whole. "Show the answer" is there for readers who don't want to guess, and for those without JavaScript.

Nothing is stored or sent.
