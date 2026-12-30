---
title: Diagrams
description: How to draw flowcharts, sequences and other diagrams from text.
seoTitle: "Mermaid diagrams without JavaScript | PancakeMD"
seoDescription: "Write a Mermaid block and the build draws it into the page: flowcharts, sequence diagrams and more, in your own colours and in dark mode."
---

:::demo
```mermaid title="From pull request to staging"
flowchart LR
  A[Pull request] --> B{Tests pass?}
  B -->|yes| C[Deploy to staging]
  B -->|no| D[Ask for changes]
  D --> A
```
:::

## Set up

Diagrams need one extra package. It is about 55 MB on your computer, and nothing of it reaches your readers:

```npm
npm install -D @mermanjs/node
```

Write a `mermaid` block, and the build draws it. Without the package, the page shows the source of the diagram and the build gives a warning.

## How it works

The build draws the diagram into the page, without a script, in the colours and font of your site. It follows dark mode, and readers can enlarge it. Search, the Markdown copy of the page and `llms.txt` keep the source.

A mistake in a diagram gives a warning with the reason, and the page shows the source.

## Kinds

We tried flowcharts, sequence, state, class and entity diagrams, Gantt charts, pie charts, Git graphs, mind maps and timelines. The [Mermaid documentation](https://mermaid.js.org/intro/) explains how to write them.

```mermaid
sequenceDiagram
  participant App
  participant API
  App->>API: POST /orders
  activate API
  API-->>App: 202 Accepted
  deactivate API
  Note over App,API: Until the order is paid
  loop Every ten seconds
    App->>API: GET /orders/81
  end
```

## Options

| Option | What it does |
|---|---|
| `title="From pull request to staging"` | Caption below the drawing, also read to screen readers |

Without a title, write `accTitle: From pull request to staging` in the diagram to name it for screen readers only.

Colours that you set in the diagram, such as `classDef dark fill:#223344`, stay as they are in both light and dark mode.
