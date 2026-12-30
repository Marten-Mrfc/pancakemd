---
title: Logs
description: Server logs with coloured levels, filters and folded stack traces.
---

```log title="latest.log" collapse-traces highlight="Lantern"
[12:00:01 INFO]: Starting minecraft server version 1.21.4
[12:00:01 INFO]: [Lantern] Loading 3 lamps
[12:00:01 WARN]: [Lantern] Lamp 'porch' has no schedule
[12:00:02 INFO]: [Lantern] Connected to the almanac
[12:00:02 ERROR]: [Lantern] Could not switch on lamp 'garden'
java.lang.IllegalStateException: No power
	at com.example.lantern.Lamp.on(Lamp.kt:88) ~[lantern.jar:?]
	at com.example.lantern.Schedule.run(Schedule.kt:41) ~[lantern.jar:?]
	at java.base/java.util.concurrent.FutureTask.run(FutureTask.java:264) ~[?:?]
	at java.base/java.lang.Thread.run(Thread.java:1583) ~[?:?]
Caused by: java.net.ConnectException: Connection refused
	at com.example.lantern.Socket.open(Socket.kt:12) ~[lantern.jar:?]
	... 3 more
[12:00:03 INFO]: Done (2.8s)! For help, type "help"
```

## Options

### Short, without filters

```log
[12:00:01 INFO]: [Lantern] Loading 3 lamps
[12:00:01 WARN]: [Lantern] Lamp 'porch' has no schedule
[12:00:02 ERROR]: [Lantern] Could not switch on lamp 'garden'
```

### Marked lines and wrapping

```log {"Look here":2} wrap showLineNumbers
2026-12-21 12:00:01,120 [main] INFO  com.example.Lantern - Reading schedules
2026-12-21 12:00:01,348 [main] WARN  com.example.Lantern - The almanac is older than a week, so sunset may be off by a few minutes until it has been downloaded again
2026-12-21 12:00:02,002 [pool-1] DEBUG com.example.Lamp - porch 60%
```

## Awkward cases

### Other formats

```log title="Containers, npm, JSON and Python"
web-1  | 2026-12-21T12:00:01Z INFO  listening on :8080
db-1   | 2026-12-21 12:00:01.123 UTC [1] LOG:  database system is ready
npm warn deprecated lamp@1.0.0: use lantern instead
npm error code E404
{"level":"info","time":"2026-12-21T12:00:01Z","msg":"lamp on"}
{"level":50,"msg":"lamp broke","lamp":"garden"}
time="2026-12-21T12:00:01Z" level=warning msg="almanac is old"
ERROR:lantern.lamp:No power
Traceback (most recent call last):
  File "/srv/lantern/lamp.py", line 88, in on
    raise NoPower()
lantern.NoPower
```

### Nothing recognised

```log
Hello from a program without levels
It just prints an ERROR in the middle of a sentence now and then
```

### Empty log

```log
```
