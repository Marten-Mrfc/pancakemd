---
title: Document an API
description: How to turn an OpenAPI or Swagger file into pages, add your own text and choose what readers can try.
seoTitle: "API docs from an OpenAPI file | PancakeMD"
seoDescription: "Turn an OpenAPI or Swagger file into API reference pages, with sample requests in several languages and a button that sends one."
---

Put the file in `content/`, and PancakeMD makes a page for every endpoint:

```text
content/
  index.md
  shop.yaml
```

`shop.yaml` becomes the section `/shop/`. A file named `openapi.yaml` takes the name of its folder, or `/api/` at the top of `content/`. PancakeMD reads OpenAPI 3.0, 3.1 and 3.2 and Swagger 2, in YAML and JSON, also when it is split over several files.

See [a whole API made this way](https://pancakemd.com/demo/api/api/shipments/create-shipment/). The section has:

- an overview with the introduction, the servers, how to sign in, every endpoint, and links to the contact and licence
- a page for each endpoint, grouped by tag, with its parameters, body and responses
- beside it, the request in curl, JavaScript, Python, Go, PHP, Ruby and Java, and an example of each response, made from the schema when the file has none
- a **Test request** button, with a window where readers fill in the request and send it
- a page for webhooks, and one for objects that contain themselves

Search finds these pages, and you can link to them as to your own. The overview links to your file. Headings such as "Responses" are in the [language](./13-languages.md) of your site, and `text` changes them: their names start with `api.`.

## Add your own text

Write in the `description` fields of the file. Markdown works there, with headings, lists, tables and code. Of HTML, only tags that format text have an effect, so a file from someone else cannot run scripts on your site.

To replace one page, create a Markdown file at the same address. For the overview of `shop.yaml` that is `content/shop/index.md`. Pages of your own in that folder appear in the same sidebar:

```text
content/
  shop.yaml
  shop/
    signing-in.md
```

In your own pages, `::endpoint[GET /orders/{id}]{to="./orders/get-order.md"}` makes a row that links to an endpoint.

## Hide an endpoint

Add `x-internal: true` to an operation or a path. It then gets no page, and the file itself is no longer published.

## Let readers send requests

![A window with the address, the key and the body of a request, and room for the answer](../images/feature-request.png){frame dark=../images/feature-request-dark.png}

**Test request** opens a window with every parameter, the key and the body. Readers send the request from there, or copy it as a curl command with their own values in it.

The request goes straight from the reader's browser to the server in your file, and no other service sees it. This means that:

- your API must accept requests from your docs website, with CORS headers. If it does not, the window says that there is no answer. The curl command still works.
- requests are real. List a test server first under `servers`, so that nobody changes real data by accident.
- a browser does not let a page set cookies, so an API that signs in with one only works on the same website.

What readers fill in is not stored. They can choose to keep their key until they close the tab, so that they don't have to fill it in on every endpoint.

To leave the button out:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	api: { console: false },
});
```

## Choose the languages

`api.samples` chooses the languages of the requests and their order, such as `["python", "curl"]`. The first one is shown until a reader picks another, and that choice stays on every endpoint. The Markdown copy of a page, which AI tools read, has only the first.

For a language that is not in the list, or a client library of your own, add `x-codeSamples` to an operation. They replace the ones that PancakeMD makes:

```yaml
x-codeSamples:
  - lang: C#
    label: Our library
    source: var order = await shop.Orders.GetAsync(7);
```

## When something is wrong

A reference that leads nowhere, or a security scheme that does not exist, is reported with the file and the line. References to other websites are not downloaded.

## Change how it looks

The pages use the components `Endpoint`, `Operation`, `Samples`, `CodeGroup`, `RequestForm`, `Fields` and `Field`. [Replace one](./06-components.md) by putting a file with that name in your `components` folder.
