---
title: Troubleshooting
description: Find out what is wrong, starting with what happens most.
---

:::wizard[What do you see?]
- Does it start?
  - No → Is the newest version installed?
    - No → Install it, and try again.
    - Yes → Look up the message below.
  - Yes → Does it stop after a while?
    - Yes → Say here what to look at first.
    - No → Write to us, and tell what you did before it went wrong.
:::

## "Port 3000 is already in use"

Use the message itself as the heading, because that is what people search for. Then say what to do:

```sh
your-app --port 3001
```

It happens when another program uses the same port. The cause comes after the solution.
