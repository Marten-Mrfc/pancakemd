---
title: Components
description: The blocks you can use in a page besides plain Markdown, with an example of each to copy.
seoTitle: "Markdown components for documentation | PancakeMD"
seoDescription: "Ready-made blocks for Markdown pages: callouts, tabs, steps, cards, charts, diagrams, quizzes, code tours and more. Each one with an example you can copy."
order: 2
---

Every block here works in any page, without an import. Each example shows its own source: copy that, and change the words.

## Which one do I need?

| You want to | Use |
|---|---|
| Warn readers before they make a mistake | [Asides](./asides.md) |
| Explain a procedure | [Steps](./steps.md), with [fill-in values](./try.md) for commands |
| Show the same thing for Windows, macOS and Linux | [Tabs](./tabs.md), or [text for some readers](./audience.md) for a whole page |
| Keep code and its output right | [Code that stays right](./tested-code.md) |
| Explain code | [Notes](./code-blocks.md#notes) for a few lines, a [tour](./tour.md) for a long block |
| Help somebody choose | A [decision table](./decide.md) or a [wizard](./wizard.md) |
| Let readers try out code for the web | [Playground](./playground.md) |
| Explain a screen | [Hotspots](./hotspots.md) |
| Show how parts work together | [Diagrams](./diagrams.md) |
| Compare numbers | [Chart](./chart.md), or a [table](./tables.md) for exact values |
| List options or parameters | [Fields](./fields.md), also read from your code |
| Hide what most people skip | [Details](./details.md) |

Plain text, lists and headings do most of the work on a good page. [Writing good docs](../guide/good-docs.md) says when a block helps, and when it gets in the way.

## Everyday

:::gallery
- [Asides](./asides.md) — Tips, warnings and other remarks
- [Tabs](./tabs.md) — One variant at a time, such as per operating system
- [Steps](./steps.md) — A numbered procedure
- [Code blocks](./code-blocks.md) — Highlighting, marks, folds and a copy button
- [Cards](./cards.md) — Links with a line about each
- [Tables](./tables.md) — Sorting, a caption, a fixed header or check marks
:::

## Text and layout

:::gallery
- [Details](./details.md) — Text behind a title, closed at first
- [Columns](./columns.md) — Short texts side by side
- [Badges and icons](./badges-and-icons.md) — A label such as New or Beta, and icons
- [Keys and commands](./keys-and-commands.md) — Shortcuts drawn as keys, and commands to copy
- [Quotes, colours and buttons](./quotes-and-buttons.md) — A quote with a name, a colour sample, a download button
- [File tree](./files.md) — Folders and files, drawn from a list
:::

## More with code

:::gallery
- [Code groups](./code-groups.md) — Code blocks behind tabs
- [Code that stays right](./tested-code.md) — Code from real files, examples that run, and types
- [Playground](./playground.md) — Code that readers change, with its result
- [Code tour](./tour.md) — A long block explained step by step
- [Fill-in values](./try.md) — Fields that fill in the commands on a page
- [Logs](./logs.md) — Server logs with levels and filters
- [Terminal replay](./replay.md) — Commands and output, one after the other
- [Math](./math.md) — Formulas in LaTeX
:::

## Pictures and drawings

:::gallery
- [Video](./video.md) — Files from your project, YouTube and Vimeo
- [Compare](./compare.md) — A slider between two images or code blocks
- [Hotspots](./hotspots.md) — Numbered pins on a screenshot
- [Chart](./chart.md) — A Markdown table drawn as bars or lines
- [Diagrams](./diagrams.md) — Flowcharts, sequences and other Mermaid drawings
- [State flow](./flow.md) — The states of an order or a connection, step by step
:::

## Questions and choices

:::gallery
- [Text for some readers](./audience.md) — Only the text for the reader’s system, plan or role
- [Wizard](./wizard.md) — A few questions that lead to one advice
- [Decision table](./decide.md) — A few questions that lead to one row of a table
- [Checklist](./checklist.md) — Tasks to tick off
- [Quiz](./quiz.md) — A multiple-choice question
- [Spoiler](./spoiler.md) — A section that stays hidden until asked for
:::

## Reference and whole pages

:::gallery
- [Fields](./fields.md) — Options and parameters, written by hand or read from your code
- [Demo](./demo.md) — An example with its own source below it
- [Glossary](./glossary.md) — Definitions of your terms where they are used
- [Changelog](./changelog.md) — Releases with dates and tags, and a filter
- [Roadmap](./roadmap.md) — What is planned, in progress and done
- [Error codes](./errors.md) — Each code with its solution, found by pasting a message
- [API pages](../guide/api.md) — A page for every endpoint in an OpenAPI file
- [Landing page](../guide/landing-page.md) — A front page with a large title, buttons and a picture
:::

## Change one, or make your own

`npx pancakemd eject Aside` puts a stylesheet for the component in your project, and [your own components](../guide/components.md) work in the same way as these. Every page here names the files of its component.
