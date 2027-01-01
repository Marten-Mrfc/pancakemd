---
title: Add a section
description: Put a blog, a changelog, API pages or a list of questions in your docs with one command.
seoTitle: "Add a blog, changelog or FAQ to your docs | PancakeMD"
seoDescription: "Add a blog, a changelog, an API reference, a tutorial, a list of questions or a glossary to your documentation with one command."
keywords: [pancakemd add, blog, faq, changelog, template, starter, module, plugin]
searches: [add a section, faq]
---

```sh
npx pancakemd add blog
```

Your site now has a blog at `/blog/`, with a first post to change. Is `pancakemd dev` running? Then it is in the sidebar at once.

## Choose a section

| Name | What you get | More about it |
|---|---|---|
| `blog` | A list of posts, and the first one | [Blog](./blog.md) |
| `changelog` | Your `CHANGELOG.md` as a page, or a new list of versions | [Changelog](../components/changelog.md) |
| `api` | An OpenAPI file with two endpoints, to put yours in its place | [Document an API](./api.md) |
| `tutorial` | Steps that lead to a first result | [Steps](../components/steps.md) |
| `faq` | Questions that open to their answer | [Details](../components/details.md) |
| `troubleshooting` | Questions that lead to the cause, and a message with its solution | [Wizard](../components/wizard.md) |
| `glossary` | Your terms, explained where they are used | [Glossary](../components/glossary.md) |

`npx pancakemd add` without a name lets you choose from those that your site does not have yet. With more names, such as `add changelog faq`, you get them all.

The example text says what goes where. Replace it before you publish.

## What it does to your site

It only adds Markdown files to your content folder, or a YAML file for `api`. They are yours from then on. There is no setting to turn on and nothing to install, because the parts that they use are in PancakeMD already.

- **To remove a section**, delete its files.
- **To give it another name**, [move it](./navigation.md#move-or-rename-a-page): `npx pancakemd move blog news`.
- **To give it another place in the sidebar**, name it in [`nav`](./navigation.md). Without that, it comes after the pages that you did name.

A file that exists never changes. Does your site have a `blog` already? Then the command stops and tells you where it is.

## Make your own sections

Do you have several sites? Put pages that each of them needs in a shared theme, and `npx pancakemd add incident` copies yours. [Share a theme](./sharing.md#share-sections) has an example.
