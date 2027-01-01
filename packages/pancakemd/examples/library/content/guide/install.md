---
title: Install
description: Add Kettle to a project and create its table.
---

:::requires[Node 22 or Bun, Postgres 15]
Older versions of Postgres miss a way to lock rows that Kettle depends on.
:::

```npm
npm install kettle
```

## Create the table

Kettle stores jobs in a table named `kettle_jobs`. Fill in your database, and copy the command:

:::try[Your database]
- `DB_USER`: Name you sign in with, such as `app`
- `DB_HOST`: Address of the server, such as `localhost`
- `DB_NAME`: Name of the database, such as `shop`
:::

```sh
DATABASE_URL=postgres://DB_USER@DB_HOST/DB_NAME npx kettle migrate
```

It is safe to run again, so it can be a step of your deploy.

:::warning[Use a direct connection]
A connection pooler in transaction mode hides notifications from the worker. Jobs still run, but only when the worker looks again, which is every five seconds.
:::

## Check that it works

:::replay[The first look]
```console
$ npx kettle migrate
Connecting to localhost…
Created kettle_jobs
$ npx kettle list
No queues yet. Add a job to make one.
```
:::
