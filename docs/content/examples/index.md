---
title: Examples
description: Whole sites you can open, read the files of and start your own from.
seoTitle: "Documentation website examples | PancakeMD"
seoDescription: "Four complete documentation sites to open and copy: an API reference, a code library, a help center and a team handbook."
order: 3
---

Each of these is a complete site, about something made up. Open one to see how it reads, and start from a copy when it looks like what you need.

:::cards
- ![Front page with a title, an install command and a code block](../images/example-library.png){dark=../images/example-library-dark.png} [Code library](./library.md) — Guides, reference, changelog and blog for a TypeScript package
- ![Page of an endpoint with its parameters and a request](../images/example-api.png){dark=../images/example-api-dark.png} [REST API](./api.md) — Reference pages from an OpenAPI file, with guides around them
- ![Front page with a search field and popular questions](../images/example-helpcenter.png){dark=../images/example-helpcenter-dark.png} [Help center](./helpcenter.md) — Answers in two languages, for customers who are not developers
- ![Page with a checklist for the first day](../images/example-handbook.png){dark=../images/example-handbook-dark.png} [Team handbook](./handbook.md) — How a small team works, with a component of its own
:::

## Which one to start from

:::decide[What are you writing?]
| Your readers | They want to | Start from |
|---|---|---|
| Developers | use a package or a program | [Code library](./library.md) |
| Developers | call an API | [REST API](./api.md) |
| Customers | solve a problem | [Help center](./helpcenter.md) |
| Colleagues | know how we work | [Team handbook](./handbook.md) |
:::

Nothing that fits? `npx pancakemd new` starts with one page, and [your first site](../guide/first-site.md) builds from there.

## What is in each

:::table{compare}
| | Library | REST API | Help center | Handbook |
|---|---|---|---|---|
| Front page with a large title | yes | no | yes | no |
| Pages from OpenAPI | no | yes | no | no |
| Options read from code | yes | no | no | no |
| Changelog | yes | yes | no | no |
| Blog or news | yes | no | no | yes |
| More languages | no | no | yes | no |
| Glossary | yes | no | no | yes |
| Page to print | yes | no | no | yes |
| Component of its own | no | no | no | yes |
:::

```sh
npx pancakemd new my-docs --example library
```

`api`, `helpcenter` and `handbook` work the same way. To see single parts working, go to [what it can do](../guide/features.md) or all [components](../components/index.md).
