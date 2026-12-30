---
title: Team handbook
description: How a small team works, from the first week to how projects run.
seoTitle: "Team handbook example | PancakeMD"
seoDescription: "A complete example of a team handbook, from the first week to how projects run. Open the site or start your own from it."
order: 4
---

Northlight is a made-up studio of eleven people. A handbook is read once from the top and then looked into, so its sidebar follows that order.

[![Page with a checklist for the first day](../images/example-handbook.png){frame dark=../images/example-handbook-dark.png}](https://pancakemd.com/demo/handbook/)

:button[Open the example]{href=https://pancakemd.com/demo/handbook/}

## What to look at

| On the site | Made with |
|---|---|
| [A first week that differs per laptop](https://pancakemd.com/demo/handbook/first-week/) | [Text for some readers](../components/audience.md), [checklist](../components/checklist.md) |
| [The people, from a list in a file](https://pancakemd.com/demo/handbook/people/) | [A component of your own](../guide/06-components.md#data-in-a-file) |
| [A procedure from the first call to the invoice](https://pancakemd.com/demo/handbook/projects/from-call-to-invoice/) | [Steps](../components/steps.md), [file tree](../components/files.md) |
| [How a price is made, with a formula and a chart](https://pancakemd.com/demo/handbook/projects/prices/) | [Math](../components/math.md), [chart](../components/chart.md) |
| [A question to check what stuck](https://pancakemd.com/demo/handbook/projects/reviews/) | [Quiz](../components/quiz.md) |
| [Asking for a holiday, as a drawing](https://pancakemd.com/demo/handbook/working/time-off/) | [Flow](../components/flow.md) |
| [News for the team](https://pancakemd.com/demo/handbook/news/) | [Blog](../guide/15-blog.md) |
| [Everything on one page, for a new colleague](https://pancakemd.com/demo/handbook/print/) | [Print](../guide/20-print-offline.md) |

## Start from it

```npm
npx pancakemd new my-docs --example handbook
cd my-docs
npm install
npm run dev
```

Change the name in `pancakemd.config.ts`, the amounts in `variables.yml` and the people in `team.yml`:

:::files
- my-docs/
  - components/
    - Team.css
    - Team.tsx A component of its own
    - theme.css
  - content/
    - data/
      - authors.yml
      - team.yml Who works here
    - glossary/
      - index.md Words that explain themselves
    - news/ A small blog
      - fourth-day.md
      - index.md
      - new-chairs.md
    - projects/
      - from-call-to-invoice.md
      - index.md
      - prices.md
      - reviews.md
    - working/
      - hours.md
      - index.md
      - time-off.md
    - first-week.md
    - index.md
    - people.md
  - package.json Written by `pancakemd new`
  - pancakemd.config.ts Serif look, print page, closed to search engines
  - variables.yml Hours and amounts, used on many pages
:::

## How it is made

`look: "print"` gives the serif headings. `Team.tsx` is a small component that reads `team.yml`, so a new colleague is a few lines in that file.

::::code-group[Files of the example]
```ts file="../../../packages/pancakemd/examples/handbook/pancakemd.config.ts" title="pancakemd.config.ts"
```

```tsx file="../../../packages/pancakemd/examples/handbook/components/Team.tsx" title="components/Team.tsx"
```

```yaml file="../../../packages/pancakemd/examples/handbook/content/data/team.yml" title="content/data/team.yml"
```

```md file="../../../packages/pancakemd/examples/handbook/content/first-week.md" title="content/first-week.md"
```

```md file="../../../packages/pancakemd/examples/handbook/content/projects/prices.md" title="content/projects/prices.md"
```

```yaml file="../../../packages/pancakemd/examples/handbook/variables.yml" title="variables.yml"
```
::::
