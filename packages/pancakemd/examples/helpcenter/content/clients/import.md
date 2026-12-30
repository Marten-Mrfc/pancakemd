---
title: Bring your client list
description: Import clients from a spreadsheet or another booking app.
---

Chairside reads a CSV file. Export one from your old app, or save your spreadsheet as CSV.

| Column | Needed | Example |
|---|---|---|
| `name` | yes | Noor de Vries |
| `email` | one of the two | noor@example.com |
| `phone` | one of the two | +31 6 1234 5678 |
| `note` | no | Allergic to ammonia |

Your file can look like this:

```csv title="clients.csv"
name,email,phone,note
Noor de Vries,noor@example.com,+31 6 1234 5678,Allergic to ammonia
Tim de Boer,tim@example.com,,
```

:::steps

1. Open **Clients → Import**.
2. Choose your file.
3. Check the first ten rows and match the columns.
4. Choose **Import**.

:::

:::warning[Permission to send mail]
Importing a client does not give you permission to send them offers. Turn that on only for people who agreed.
:::
