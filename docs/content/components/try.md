---
title: Fill-in values
description: Fields for a host name or a path, which then appear in every command on the page.
seoTitle: "Commands with fill-in values | PancakeMD"
seoDescription: "Let readers type their host name or path once, and see it in every command on the page. The values stay in their browser."
---

::::demo
:::try[Your server]
- `YOUR_USER`: Name you log in with, such as `deploy`
- `YOUR_DOMAIN`: Address of the server, such as `example.com`
:::

```bash
rsync -a dist/ YOUR_USER@YOUR_DOMAIN:/var/www/site
ssh YOUR_USER@YOUR_DOMAIN systemctl reload nginx
```
::::

Each item starts with the text to replace, exactly as it stands in the code. The rest is the label. When it holds more code, the last piece is the example in the empty field.

The values also appear in `inline code`, and the copy buttons copy the filled-in text. A click on a marked name goes to its field. A name that no code on the page uses is reported during the build.

Values stay in the reader's browser, for every page of the site that asks for the same name, and are never sent. Without JavaScript the page still says what to replace.

:::warning
Don't ask for passwords or keys. The values are stored as plain text in the browser.
:::
