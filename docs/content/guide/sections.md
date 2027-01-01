---
title: Add pages, sections and services
sidebarLabel: Add with one command
description: One command for a new page, a blog, another language or a visitor counter.
seoTitle: "Add a blog, a language or analytics to your docs | PancakeMD"
seoDescription: "Add a page, a blog, a changelog, a second language, hosting, comments or visitor counts to your documentation with one command."
keywords: [pancakemd add, blog, faq, changelog, template, new page, integrations, services, starter, module, plugin]
searches: [add a section, faq, new page, integrations]
---

```sh
npx pancakemd add
```

Choose with the arrow keys, or type a few letters. Next to the list you see what each choice gives you. Only what your site does not have yet is in it.

```ansi file="../_terminal/add.ansi" title="npx pancakemd add"
```

Enter chooses, and Escape goes one question back. Do you know the name already? Then write it behind the command.

## A page

```sh
npx pancakemd add page
```

It asks what kind of page you want, in which folder and with which title. The page then has an outline that says what goes where.

| Kind | For |
|---|---|
| `how-to` | Steps to get one thing done |
| `tutorial` | A first result, for somebody who is new |
| `reference` | Options and values to look up |
| `explanation` | How something works, and why |
| `troubleshooting` | From what people see to the solution |
| `post` | News with a date, in your [blog](./blog.md) |
| `blank` | Only a title |

[Good documentation](./good-docs.md) helps you choose. In a folder where the files have [numbers](./navigation.md#put-pages-in-order), the page gets the next one. To skip the questions, answer them in the command:

```sh
npx pancakemd add page guide/backup --kind how-to --title "Make a backup"
```

## A section

```sh
npx pancakemd add blog
```

| Name | What you get | More about it |
|---|---|---|
| `blog` | A list of posts, and the first one | [Blog](./blog.md) |
| `changelog` | Your `CHANGELOG.md` as a page, or a new list of versions | [Changelog](../components/changelog.md) |
| `api` | An OpenAPI file with two endpoints, to put yours in its place | [Document an API](./api.md) |
| `tutorial` | Steps that lead to a first result | [Steps](../components/steps.md) |
| `faq` | Questions that open to their answer | [Details](../components/details.md) |
| `troubleshooting` | Questions that lead to the cause, and a message with its solution | [Wizard](../components/wizard.md) |
| `glossary` | Your terms, explained where they are used | [Glossary](../components/glossary.md) |
| `roadmap` | What is planned, in progress and done | [Roadmap](../components/roadmap.md) |
| `errors` | Each error code with its cause and solution | [Error codes](../components/errors.md) |

With more names, such as `add changelog faq`, you get them all. The files are yours from then on.

- **To remove a section**, delete its files.
- **To give it another name**, [move it](./navigation.md#move-or-rename-a-page): `npx pancakemd move blog news`.
- **To give it another place in the sidebar**, name it in [`nav`](./navigation.md). Without that, it comes after the pages that you did name.

## A language

```sh
npx pancakemd add language nl
```

This lists Dutch in the config, and copies your home page to `content/nl/` to translate. The other pages show the original until you translate them. [Languages](./languages.md) tells how that works.

Is your site not in English now? Say so: `npx pancakemd add language en --from nl`.

## A service

| Name | What you get | More about it |
|---|---|---|
| `cloudflare` | Hosting, a search for AI agents and stored feedback | [Cloudflare](./cloudflare.md) |
| `github-pages` | Hosting from your repository, and a check of each pull request | [Publishing](./publishing.md#github-pages) |
| `plausible`, `umami`, `posthog` | Visitor counts without cookies | [Visitor counts](./analytics.md) |
| `comments` | A discussion on GitHub below your posts | [Comments](./feedback.md#comments-below-a-page) |

These change your config. A service that you do not add puts nothing in your pages.

Other services are not in the list, because PancakeMD does the same by itself or because they would make every page slower. Is yours missing? [Add its tag](./scripts.md#a-tag-from-a-service) yourself.

## What it does to your site

It adds files, and for a language or a service it adds lines to your config. A page that exists never changes. Does your site have a `blog` already? Then the command stops and tells you where it is.

Is your config written in such a way that it is not clear where a line goes? Then it stays as it is, and you see the line to put in.

## Make your own sections

Do you have several sites? Put pages that each of them needs in a shared theme, and `npx pancakemd add incident` copies yours. [Share a theme](./sharing.md#share-sections) has an example.
