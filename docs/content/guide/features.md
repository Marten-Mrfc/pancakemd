---
title: What it can do
description: Everything on one page, working. Each part links to how you make it yourself.
seoTitle: "Features, all on one page | PancakeMD"
seoDescription: "Everything PancakeMD can do, working on one page: search, callouts, code, diagrams, charts, API pages, versions and languages."
keywords: [features, showcase, overview, demo]
order: 2
---

This page is Markdown, like yours will be. Click, type and hover: nothing here is a picture, unless it shows another site.

## Text that helps

::::tabs
:::tab[Asides]{icon=lightbulb}

:::tip[Keep the old address working]
Put `redirectFrom: /install/` in the page that takes its place.
:::

[More about asides](../components/asides.md)

:::
:::tab[Steps]{icon=list-ordered}

<Steps checkable>

1. Write a page.
2. Look at it in the browser.
3. Click a number when you are done with it.

</Steps>

[More about steps](../components/steps.md)

:::
:::tab[Files]{icon=folder-tree}

:::files
- content/
  - **index.md** The front page
  - guide/
    - 01-install.md
    - 02-use.md
:::

[More about file trees](../components/files.md)

:::
:::tab[Words]{icon=book-a}

Hover over directive or frontmatter: both are in the [glossary](../components/glossary.md), and get a card by themselves. So does [a link to another page](../reference/04-tokens.md).

Press :kbd[Mod+K] for search, copy :cmd[npx pancakemd dev] with a click, and see :badge[New] or :color[#2359a8] in the middle of a sentence.

:::
::::

There are [tabs](../components/tabs.md), [cards](../components/cards.md), [columns](../components/columns.md), [tables that sort](../components/tables.md), [quotes](../components/quotes-and-buttons.md) and more, all in the [list of components](../components/index.md).

## Code that explains itself

Point at a name to see its type, and at a number to see which lines it is about:

```ts types title="porch.ts"
interface Lamp {
	/** From 0 to 100. */
	level: number;
}
declare function fade(lamp: Lamp, to: number, seconds?: number): Promise<number>;
declare const lamps: Map<string, Lamp>;
// ---cut---
const porch = lamps.get("porch"); // (1)

if (porch) {
	const before = await fade(porch, 80, 2); // (2)
}
```

1. This may be `undefined`, so the next line checks it.
2. The answer is the level from before.

Or let one version turn into the next. Click the second tab:

:::code-group[From callbacks to await]{morph}
```js title="Before"
readFile("lamps.json", (error, text) => {
	if (error) throw error;
	start(JSON.parse(text));
});
```

```js title="After"
const text = await readFile("lamps.json");
start(JSON.parse(text));
```
:::

A log gets filters, and folds what you don't need:

```log title="latest.log" collapse-traces
[12:00:01 INFO]: Starting server
[12:00:01 INFO]: [Lantern] Loading 3 lamps
[12:00:01 WARN]: [Lantern] Lamp 'porch' has no schedule
[12:00:02 ERROR]: [Lantern] Could not switch on lamp 'garden'
java.lang.IllegalStateException: No power
	at com.example.lantern.Lamp.on(Lamp.kt:88)
	at com.example.lantern.Schedule.run(Schedule.kt:41)
	at java.base/java.lang.Thread.run(Thread.java:1583)
[12:00:03 INFO]: Done (2.8s)!
```

[Code blocks](../components/code-blocks.md), [code groups](../components/code-groups.md), [logs](../components/logs.md), [tours through code](../components/tour.md) and [terminal sessions that play](../components/replay.md) each have a page.

## Drawings from text

A table becomes a chart, and arrows become a diagram. Both follow the theme, and neither needs a script to be seen.

:::chart[Hours of daylight]{type=line}
| Month | Amsterdam | Equator |
|---|---|---|
| Jan | 8.2 | 12.1 |
| Mar | 11.7 | 12.1 |
| May | 15.7 | 12.1 |
| Jul | 16.3 | 12.1 |
| Sep | 12.6 | 12.1 |
| Nov | 8.7 | 12.1 |
:::

```mermaid
sequenceDiagram
  participant App
  participant API
  App->>API: POST /orders
  API-->>App: 202 Accepted
  loop Every ten seconds
    App->>API: GET /orders/81
  end
```

Formulas work the same way: $E = \frac{I}{r^2}$. See [charts](../components/chart.md), [diagrams](../components/diagrams.md) and [math](../components/math.md).

## Questions instead of long pages

A reader answers, and sees only what is about them.

:::wizard[Which start is right for me?]{#start}
- Do you have docs already?
  - Yes → Are they made with another tool?
    - Yes, Docusaurus, VitePress, Starlight or MkDocs → Run `npx pancakemd migrate ./old ./new`. [How to move](./09-moving.md)
    - Another tool, or none → Run `npx pancakemd dev` in that folder. [What it understands](./18-any-folder.md)
  - No → Do you want to fill in an example?
    - Yes → Run `npx pancakemd new my-docs --example library`. [All examples](../examples/index.md)
    - No, start empty → Run `npx pancakemd new my-docs`. [Get started](./01-start.md)
:::

There is also a [quiz](../components/quiz.md), a [decision table](../components/decide.md), a [checklist](../components/checklist.md) that remembers, [fields that fill in commands](../components/try.md) and [text for some readers](../components/audience.md).

## Search that forgives

Type a mistake, and it still finds the page. It runs in the browser, so there is no service to pay or to trust.

![The search window. "shedule" shows results for "schedule", with a preview of the first page beside them](../images/feature-search.png){frame dark=../images/feature-search-dark.png}

Try it here, for example with `redirct`:

::search-field

[More about search](./11-search.md)

## A whole API from one file

An OpenAPI file becomes a page per endpoint, with requests in seven languages. Readers can send one without leaving the page.

![A window with the address, the key and the body of a request, and room for the answer](../images/feature-request.png){frame dark=../images/feature-request-dark.png}

[Open the example](https://pancakemd.com/demo/api/api/shipments/create-shipment/), or read [how to document an API](./12-api.md).

## Versions, languages and a blog

:::showcase
### Every language

Readers switch and stay on the same page. What is not translated yet shows the original, with a line that says so. [Languages](./13-languages.md)

![A Dutch page of a help center, with the list of languages open](../images/feature-languages.png){dark=../images/feature-languages-dark.png}

### Every version

Older versions come from a git tag, so there are no copies in your repository. [Versions](./14-versions.md)

![An old page with a line that links to the current version, and the list of versions open](../images/feature-versions.png){dark=../images/feature-versions-dark.png}

### A blog

A page with a date is a post. Lists, tags, authors and feeds follow by themselves. [Blog](./15-blog.md)

![A list of posts with their authors, dates and tags](../images/feature-blog.png){dark=../images/feature-blog-dark.png}
:::

## Nice to write in

`pancakemd dev` shows a change in the browser as soon as you save. When something is wrong it shows where, and goes away when you fix it:

![The error screen: the message, the file, and the line with a wavy mark below the mistake](../images/feature-error.png){frame dark=../images/feature-error-dark.png}

`pancakemd check --fix` repairs what has one clear answer:

```ansi file="../_terminal/fix.ansi#L1-L10" title="pancakemd check --fix"
```

[All commands](../reference/03-commands.md)

## Ready for readers and for AI

:::columns
**People** get a dark theme, a page they can [use with the keyboard](./17-accessibility.md), a page to [print](./20-print-offline.md), and the site [without internet](./20-print-offline.md#read-offline) if you like.

---

**Assistants** get every page as Markdown, an `llms.txt`, and [tools to search](./19-ai.md) your docs. You decide [who may read them](./19-ai.md#who-may-read-your-site).
:::

## And it is yours

Every part of the page is a small file that you can replace, also the header and the search window:

```tsx title="components/Footer.before.tsx"
export default function Thanks() {
	return <p class="thanks">Made in Twente.</p>;
}
```

[Colours and styles](./05-styles.md) is the quickest start. [Changing components](./06-components.md) goes all the way.

:::cta[Seen enough?]
Your own site is two commands away.

[Get started](./01-start.md) [Look at whole example sites](../examples/index.md)
:::
