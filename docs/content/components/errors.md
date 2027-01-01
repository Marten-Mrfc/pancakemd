---
title: Error codes
description: Each code with its cause and solution, in a list where readers paste their message.
seoTitle: "Error code reference in Markdown | PancakeMD"
seoDescription: "Document error codes so that readers paste the message they got and see the solution, with an address for each code that your app can open."
keywords: [errors, error messages, exceptions, status codes, troubleshooting, codes]
searches: [error codes]
---

::::demo
:::errors
## `E1042` The lamp does not answer

It has no power, or it is too far away. Hold its button for five seconds, and look for it again:

```sh
lantern scan
```

## `E1043` The lamp has an old version

Keep it on, and run `lantern update porch`.

## `E1051` Two lamps have the same name

Give one of them another name with `lantern rename`.

## `E2001` The file lantern.yml cannot be read

The message says in which line. Most of the time a space is missing after a colon.

## `E2002` The time is not a time

Write hours and minutes with quotes around them, such as `"23:00"`.
:::
::::

Paste `Error: lamp 'porch' does not answer (after 3 tries)` in the field. It finds the right one, although the text is different.

`npx pancakemd add errors` makes a page with it.

## When to use it

Use it when your product shows codes or fixed messages, and people look those up one at a time.

| Your case | Use |
|---|---|
| Three messages or fewer | Normal headings on your page with [troubleshooting](../guide/good-docs.md) |
| Readers see that something is wrong, without a message | A [wizard](./wizard.md) |
| Answers of an API, such as 404 | [API pages](../guide/api.md), which have them already |

## How to write it

Put `:::errors` around headings that start with a code. What stands below a heading is the answer, with any other block in it.

- A heading without a code makes a group, such as "Settings".
- From five codes on, there is a field to search in them.

````md
:::errors
## Settings

## `E2001` The file cannot be read

A space is missing after a colon.
:::
````

## Open the right one from your app

The code is the address. Let your app show it with the message:

```text
Error E1042: lamp "porch" does not answer
See https://docs.example.com/errors/#E1042
```

The link opens that answer and scrolls to it. Small letters or capitals make no difference.

## For every reader

Without scripts, readers open each code with a click and the field is not there. On paper every answer is open. The codes are headings, so the search of your site and assistants find them too.

## Change its looks

The looks are in `Errors.css`, and `Errors.client.ts` is the field. `npx pancakemd eject Errors` starts a stylesheet of your own. `--pc-error-code` is the width of the column with codes.
