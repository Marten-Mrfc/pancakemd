---
title: Fill-in values
description: Fields for a name or an address, which then appear in every command on the page.
seoTitle: "Commands with fill-in values | PancakeMD"
seoDescription: "Let readers type their host name or path once, and see it in every command on the page. The values stay in their browser."
keywords: [placeholder, variables, personalise, template, input, copy paste]
---

::::demo
:::try[Your server]
- `YOUR_USER`: Name you sign in with, such as `deploy`
- `YOUR_DOMAIN`: Address of the server, such as `example.com`
:::

```bash
rsync -a dist/ YOUR_USER@YOUR_DOMAIN:/var/www/site
ssh YOUR_USER@YOUR_DOMAIN systemctl reload nginx
```
::::

A reader fills in two words, and can then copy every command on the page as it is. Nobody forgets to replace a name.

## When to use it

Use it when the same value stands in more than one command, or inside a long one. For a value that is the same for everybody, such as the newest version, use a [value from your files](../guide/reuse.md#values).

## How to write it

- Each item starts with the text to replace, exactly as it stands in the code. Capitals make it stand out for readers without scripts.
- The rest of the item is the label of the field.
- When the label holds code too, the last piece is the example in the empty field.

A name that no code on the page uses gives a warning.

The values also appear in `inline code`, and the copy buttons copy the filled-in text. A click on a marked name goes to its field. Every page of the site that asks for the same name gets the same value.

:::warning[Do not ask for passwords or keys]
The values stay in the reader's browser and are never sent. But they are stored there as plain text.
:::

## Change its looks

The looks are in `Try.css`. `npx pancakemd eject Try` starts a stylesheet of your own.
