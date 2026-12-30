---
title: Reviews
description: How we look at each other's work before a client does.
---

Nothing reaches a client that only its maker has seen.

::::tabs{syncKey=craft}
:::tab[Design]
Bring the screen and the question you want answered. "Is this good?" is not a question.
:::
:::tab[Code]
Open a pull request under 400 lines. Say how you tried it, and mark what you are unsure about:

```diff lang="ts"
- const total = price * 1.21;
+ const total = price * (1 + vat); // Is vat ever missing?
```
:::
::::

## Giving a review

- Say what you would change and why.
- Mark what is only taste as such.
- Answer within a working day.

:::quiz[A colleague's button is a shade you dislike. It passes contrast checks. What do you do?]
- [ ] Block the review
  - Blocking is for things that break.
- [x] Mention it and mark it as taste
  - The maker decides.
- [ ] Change it yourself
  - Then nobody learns what you saw.
:::
