---
title: REST API
description: Reference pages from an OpenAPI file, with guides around them.
seoTitle: "API documentation example | PancakeMD"
seoDescription: "A complete example of API documentation made from an OpenAPI file, with guides around it. Open the site, read its files or start from it."
order: 2
---

Parcelroute is a made-up courier service. The whole reference comes from one OpenAPI file. The other pages tell what such a file can't.

[![Page of an endpoint with its parameters and a request](../images/example-api.png){frame dark=../images/example-api-dark.png}](https://pancakemd.com/demo/api/)

:button[Open the example]{href=https://pancakemd.com/demo/api/}

## What to look at

| On the site | Made with |
|---|---|
| [An endpoint with requests in five languages, and a button to send one](https://pancakemd.com/demo/api/api/shipments/create-shipment/) | [Document an API](../guide/api.md) |
| [From a key to a first parcel in numbered steps](https://pancakemd.com/demo/api/first-shipment/) | [Steps](../components/steps.md) |
| [A request that fills in your own key](https://pancakemd.com/demo/api/signing-in/) | [Try it](../components/try.md) |
| [What can go wrong, found by answering questions](https://pancakemd.com/demo/api/errors/) | [Wizard](../components/wizard.md), [sortable table](../components/tables.md) |
| [The way of a parcel as a drawing, and how long it takes](https://pancakemd.com/demo/api/statuses/) | [Flow](../components/flow.md), [chart](../components/chart.md) |
| [Messages your server receives](https://pancakemd.com/demo/api/webhooks/) | [Code groups](../components/code-groups.md), [an example that is tested](../components/tested-code.md#examples-that-run) |
| [Changes per date](https://pancakemd.com/demo/api/changelog/) | [Changelog](../components/changelog.md) |

## Start from it

```npm
npx pancakemd new my-docs --example api
cd my-docs
npm install
npm run dev
```

Put your own OpenAPI file in place of `content/api.yaml`:

:::files
- my-docs/
  - components/
    - theme.css The colour
  - content/
    - api.yaml Your OpenAPI file
    - changelog.md
    - errors.md
    - first-shipment.md
    - index.md
    - signing-in.md
    - statuses.md
    - webhooks.md
  - package.json Written by `pancakemd new`
  - pancakemd.config.ts Languages of the samples, order, AI crawlers
:::

## How it is made

Pages of your own link to an endpoint as to any other page. `aiCrawlers: "no-training"` lets assistants answer from the docs, and [asks them not to train on them](../guide/ai.md#who-may-read-your-site).

::::code-group[Files of the example]
```ts file="../../../packages/pancakemd/examples/api/pancakemd.config.ts" title="pancakemd.config.ts"
```

```md file="../../../packages/pancakemd/examples/api/content/first-shipment.md" title="content/first-shipment.md"
```

```md file="../../../packages/pancakemd/examples/api/content/errors.md" title="content/errors.md"
```

```yaml file="../../../packages/pancakemd/examples/api/content/api.yaml#L1-L78" title="content/api.yaml (the start)"
```
::::
