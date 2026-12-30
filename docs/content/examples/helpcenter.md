---
title: Help center
description: Answers for the customers of a product, in two languages and with no code in sight.
seoTitle: "Help center example | PancakeMD"
seoDescription: "A complete example of a help center in two languages, for customers and without any code. Open the site or start your own from it."
order: 3
---

Chairside is a made-up booking program for salons. Its readers are not developers: they search, follow steps and want to know what to do next.

[![Front page with a search field and popular questions](../images/example-helpcenter.png){frame dark=../images/example-helpcenter-dark.png}](https://pancakemd.com/demo/helpcenter/)

:button[Open the example]{href=https://pancakemd.com/demo/helpcenter/}

## What to look at

| On the site | Made with |
|---|---|
| [A front page that starts with the search field](https://pancakemd.com/demo/helpcenter/) | [Search field](../components/quotes-and-buttons.md#search-field) |
| [The same page in Dutch, in a site that is only partly translated](https://pancakemd.com/demo/helpcenter/nl/) | [Languages](../guide/13-languages.md) |
| [A screenshot with numbered pins, also in the dark theme](https://pancakemd.com/demo/helpcenter/bookings/calendar/) | [Hotspots](../components/hotspots.md) |
| [Steps for a computer or for a phone](https://pancakemd.com/demo/helpcenter/bookings/move/) | [Text for some readers](../components/audience.md) |
| [A question that leads to the right answer](https://pancakemd.com/demo/helpcenter/bookings/no-shows/) | [Wizard](../components/wizard.md) |
| [Which plan to take, and what is in each](https://pancakemd.com/demo/helpcenter/account/plans/) | [Decide](../components/decide.md), [tables](../components/tables.md) |
| ["Was this page helpful?"](https://pancakemd.com/demo/helpcenter/start/) | [Feedback](../guide/20-print-offline.md#reader-feedback) |

## Start from it

```npm
npx pancakemd new my-docs --example helpcenter
cd my-docs
npm install
npm run dev
```

Change the name in `pancakemd.config.ts` and replace the pages with yours. Remove `languages` and the folder `nl` if you need one language:

:::files
- my-docs/
  - content/
    - account/
      - index.md
      - plans.md
      - team.md
    - bookings/
      - calendar.md
      - index.md
      - move.md
      - no-shows.md
      - online.md
    - clients/
      - import.md
      - index.md
      - privacy.md
    - images/
      - calendar-dark.svg
      - calendar.svg
    - nl/ Only what is translated so far
      - bookings/
        - index.md
        - move.md
      - index.md
      - start.md
    - contact.md
    - index.md A question first, then the common answers
    - news.md
    - start.md
  - package.json Written by `pancakemd new`
  - pancakemd.config.ts Languages, footer, feedback, words that mean the same
:::

## How it is made

A translated page has the same path inside `nl/`. Pages that are not there show the English text, with a line above it.

::::code-group[Files of the example]
```ts file="../../../packages/pancakemd/examples/helpcenter/pancakemd.config.ts" title="pancakemd.config.ts"
```

```md file="../../../packages/pancakemd/examples/helpcenter/content/index.md" title="content/index.md"
```

```md file="../../../packages/pancakemd/examples/helpcenter/content/bookings/calendar.md" title="content/bookings/calendar.md"
```

```md file="../../../packages/pancakemd/examples/helpcenter/content/bookings/move.md" title="content/bookings/move.md"
```

```md file="../../../packages/pancakemd/examples/helpcenter/content/nl/bookings/move.md" title="content/nl/bookings/move.md"
```
::::
