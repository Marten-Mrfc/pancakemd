---
title: Document an API
description: Turn an OpenAPI or Swagger file into pages, add your own text and let readers send requests.
seoTitle: "API docs from an OpenAPI file | PancakeMD"
seoDescription: "Turn an OpenAPI or Swagger file into API reference pages, with sample requests in several languages and a button that sends one."
keywords: [openapi, swagger, rest, endpoint, reference, try it, curl]
searches: [api docs, openapi, swagger]
---

Put the file in `content/`, and every endpoint gets a page:

:::files
- content/
  - index.md
  - shop.yaml Becomes the section `/shop/`
:::

[![Page of an endpoint with its parameters and a request](../images/example-api.png){frame dark=../images/example-api-dark.png}](https://pancakemd.com/demo/api/api/shipments/create-shipment/)

[Open this example](https://pancakemd.com/demo/api/api/shipments/create-shipment/), or [see its files](../examples/api.md). PancakeMD reads OpenAPI 3.0, 3.1 and 3.2 and Swagger 2, in YAML and JSON, also when it is split over several files. A file named `openapi.yaml` takes the name of its folder, or `/api/` at the top of `content/`.

## What you get

- **An overview** with the introduction, the servers, how to sign in and every endpoint
- **A page for each endpoint**, grouped by tag, with its parameters, body and responses
- **The request** in curl, JavaScript, Python, Go, PHP, Ruby and Java, and an example of each response, made from the schema when the file has none
- **A button that sends it**, with a form for every value
- **Webhooks** on a page of their own

Search finds these pages, and you can link to them as to your own.

## Add your own text

Write in the `description` fields of the file. Headings, lists, tables and code work there. Scripts do not, so a file from someone else cannot harm your site.

What an API needs besides its reference is a guide: how to sign in, and the first request that works. Put those pages in a folder with the same name. They appear in the same sidebar:

:::files
- content/
  - shop.yaml
  - shop/
    - index.md Replaces the overview
    - signing-in.md A page of your own
:::

A page at the same address as a generated one replaces it. To link to an endpoint from your text, `::endpoint` makes a row of it:

```md
::endpoint[GET /orders/{id}]{to="./orders/get-order.md"}
```

## Hide an endpoint

Add `x-internal: true` to an operation or a path. It then gets no page, and the file itself is no longer published.

## Let readers send requests

![A window with the address, the key and the body of a request, and room for the answer](../images/feature-request.png){frame dark=../images/feature-request-dark.png}

**Test request** goes straight from the reader's browser to the server in your file. No other service sees it. Three things to know before you publish:

- **Your API has to allow it**, with CORS headers for the address of your docs. Without those, the window says that there is no answer. The curl command in it still works.
- **Requests are real.** List a test server first under `servers`, so that nobody changes real data by accident.
- **A page cannot set cookies.** An API that signs in with one only works on the same website.

What readers fill in is not stored. They can choose to keep their key until they close the tab.

To leave the button out:

```ts title="pancakemd.config.ts"
export default defineConfig({
	api: { console: false },
});
```

## Choose the languages

`api.samples` sets the languages and their order, such as `["python", "curl"]`. Readers see the first one until they pick another, and that choice stays on every page.

Do you have a client library? Show that instead, with `x-codeSamples` in an operation:

```yaml
x-codeSamples:
  - lang: C#
    label: Our library
    source: var order = await shop.Orders.GetAsync(7);
```

## Change the words and the looks

Headings such as "Responses" are in the [language](./languages.md) of your site. `text` in the config changes them: their names start with `api.`.

The pages are made with `Endpoint`, `Operation`, `Samples`, `CodeGroup`, `RequestForm`, `Fields` and `Field`. [Change one](./components.md) as any other component.

## When something is wrong

A reference that leads nowhere, or a way to sign in that is not described, is reported with the file and the line. The [messages about OpenAPI](../reference/08-problems.md#openapi) are all in the list of problems. References to other websites are not downloaded.
