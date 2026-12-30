---
title: Glossary
description: What the words in these docs mean.
order: 5
terms:
  Worker: A process that takes jobs from a queue and runs their handlers.
  Handler: The function that does the work of a job.
  Idempotent:
    description: Safe to do twice, because the second time changes nothing.
    aliases: [safe to repeat]
    link: ../blog/safe-to-repeat.md
  Pooler: A program between your code and Postgres that shares a few connections among many clients.
---

<Glossary />
