---
title: How far one table goes
description: We filled a queue with a million jobs to find out when you need something else.
date: 2026-12-09
authors: [tom, ines]
tags: [guide, performance]
---

"Isn't a database too slow for this?" is the question we get most. So we measured where it stops.

<!-- truncate -->

A small server with four cores held a million waiting jobs. Three workers took them out as fast as they could, and did nothing with them.

:::chart[Jobs per second with a million in the table]
| Setup | Jobs per second |
|---|---|
| One job per query | 410 |
| Ten jobs per query | 2,310 |
| Ten per query, table on SSD | 5,900 |
:::

Kettle takes ten jobs per query by itself. That is 8 million jobs an hour on a server of 20 euros a month.

:::quote[Tom Verhagen]{role="Contributor"}
The day you outgrow this, you have enough customers to pay for a real queue server.
:::

Do you send more than that every hour, all day? Then use a queue server. For everybody else, one table is one thing less to look after.
