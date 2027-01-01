---
title: Diagrams
description: Flowcharts, sequences and other drawings from text, in the colours of your site.
seoTitle: "Mermaid diagrams without JavaScript | PancakeMD"
seoDescription: "Write a Mermaid block and the build draws it into the page: flowcharts, sequence diagrams and more, in your own colours and in dark mode."
keywords: [mermaid, flowchart, sequence diagram, architecture, graph, uml, gantt, erd]
searches: [mermaid, flowchart]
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

You write the text, and the build draws it. That makes a diagram as easy to change as a sentence.

## Set up

Diagrams need one extra package. It is about 55 MB on your computer, and nothing of it reaches your readers:

```npm
npm install -D @mermanjs/node
```

Then write a `mermaid` block. Without the package, the page shows the source and the build gives a warning.

## When to use one

A diagram helps when more than two things depend on each other. Keep it below ten boxes, and put the words on the arrows.

| Your case | Use |
|---|---|
| One thing after another, without branches | [Steps](./steps.md) |
| States that readers want to try out | [State flow](./flow.md) |
| Questions that lead to an advice | [Wizard](./wizard.md) |
| Numbers | [Chart](./chart.md) |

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

## For every reader

- The drawing is part of the page, without a script. It follows dark mode, and readers can enlarge it.
- Search, the Markdown copy and `llms.txt` keep the source, so assistants can read the diagram.
- A screen reader reads the title. Say in the text what the drawing means, because its boxes are hard to follow by ear.
- A mistake gives a warning with the reason, and the page shows the source.

## Change its looks

The looks are in `Diagram.css`. `npx pancakemd eject Diagram` starts a stylesheet of your own.
