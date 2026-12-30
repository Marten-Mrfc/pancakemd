---
title: Logs
description: How to show the output of a server, with its errors easy to find.
seoTitle: "Log viewer for Markdown pages | PancakeMD"
seoDescription: "Show server logs with their levels in colour, stack traces folded and a button to the next error. Works for Log4j, Docker, npm and JSON lines."
---

```log title="latest.log" collapse-traces highlight="Lantern"
[12:00:01 INFO]: Starting server
[12:00:01 INFO]: [Lantern] Loading 3 lamps
[12:00:01 WARN]: [Lantern] Lamp 'porch' has no schedule
[12:00:02 ERROR]: [Lantern] Could not switch on lamp 'garden'
java.lang.IllegalStateException: No power
	at com.example.lantern.Lamp.on(Lamp.kt:88)
	at com.example.lantern.Schedule.run(Schedule.kt:41)
	at java.base/java.lang.Thread.run(Thread.java:1583)
[12:00:03 INFO]: Done (2.8s)!
```

````md
```log title="latest.log" collapse-traces highlight="Lantern"
[12:00:01 INFO]: Starting server
[12:00:01 INFO]: [Lantern] Loading 3 lamps
…
```
````

Paste the log as it is, in a `log` block. PancakeMD finds the level in the output of Minecraft servers, Log4j, Spring, Python, Docker and npm, and in JSON lines. Lines without a level belong to the entry above them. A log of eight lines or more gets buttons to filter by level and to go to the next error.

## Options

| Option | What it does |
|---|---|
| `collapse-traces` | Shows the first line of each stack trace and folds the rest |
| `highlight="text"` | Marks text, such as the name of your plugin |
| `title="latest.log"` | Name above the log |
| `{4}` `{"Look here":4}` | Marks lines, with a label if you like |
| `showLineNumbers` `wrap` | Work as in [code blocks](./code-blocks.md) |
