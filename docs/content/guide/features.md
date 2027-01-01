---
title: What it can do
description: Everything on one page, working. Each part links to how you make it yourself.
seoTitle: "Features, all on one page | PancakeMD"
seoDescription: "Everything PancakeMD can do, working on one page: search, callouts, code, diagrams, charts, API pages, versions and languages."
keywords: [features, showcase, overview, demo]
---

This page is a Markdown file, like yours will be. Click, type and point: only the parts about whole sites are pictures.

## Say what matters

::::tabs
:::tab[Asides]{icon=lightbulb}

:::tip[Keep the old address working]
Put `redirectFrom: /install/` in the page that takes its place.
:::

[Asides](../components/asides.md) come in 13 kinds, and the alerts of GitHub work too.

:::
:::tab[Steps]{icon=list-ordered}

<Steps checkable>

1. Write a page.
2. Look at it in the browser.
3. Click a number when you are done with it.

</Steps>

Your browser remembers the [steps](../components/steps.md) that you ticked off.

:::
:::tab[Files]{icon=folder-tree}

:::files
- content/
  - **index.md** The front page
  - guide/
    - 01-install.md
    - 02-use.md
:::

A nested list becomes a [file tree](../components/files.md). A click copies the path.

:::
:::tab[Words]{icon=book-a}

Point at directive or frontmatter. Both are in the [glossary](../components/glossary.md), and get a card by themselves. So does [a link to another page](../reference/04-tokens.md).

Press :kbd[Mod+K] to search, click :cmd[npx pancakemd dev] to copy it, and see :badge[New] or :color[#2359a8] in the middle of a sentence.

:::
::::

## Explain code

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

One version can turn into the next. Click the second tab:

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

Readers can change code for the web, and see what it does. Make the lamp rounder or another colour:

:::playground[A lamp]{height=150}
```css
#lamp {
  padding: 1rem 2rem;
  border-radius: 8px;
  background: gold;
  color: #222;
}
```

```html
<button id="lamp">Lamp</button>
```
:::

Commands take the values of the reader. Type a name:

:::try[Your lamp]
- `YOUR_LAMP`: Name of the lamp, such as `porch`
:::

```sh
lantern on YOUR_LAMP --level 80
```

A log gets filters, and folds what nobody needs:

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

More about [code blocks](../components/code-blocks.md), [examples that are tested](../components/tested-code.md), [playgrounds](../components/playground.md), [code groups](../components/code-groups.md), [fill-in values](../components/try.md), [logs](../components/logs.md), [tours through code](../components/tour.md) and [terminal sessions that play](../components/replay.md).

## Draw with text

A table becomes a [chart](../components/chart.md), and arrows become a [diagram](../components/diagrams.md). Both follow the light and the dark theme, and are there without JavaScript.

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

So does a formula: $E = \frac{I}{r^2}$. That is [math](../components/math.md).

## Ask instead of explain

A reader answers, and sees only what is about them:

:::wizard[Which start is right for me?]{#start}
- Do you have docs already?
  - Yes → Are they made with another tool?
    - Yes, such as Docusaurus, MkDocs, Mintlify or GitBook → Run `npx pancakemd migrate ./old ./new`. [How to move](./moving.md)
    - Another tool, or none → Run `npx pancakemd dev` in that folder. [What it understands](./any-folder.md)
  - No → Do you want to fill in an example?
    - Yes → Run `npx pancakemd new my-docs --example library`. [All examples](../examples/index.md)
    - No, start empty → Run `npx pancakemd new my-docs`. [Get started](./start.md)
:::

Next to this [wizard](../components/wizard.md) there are a [quiz](../components/quiz.md), a [decision table](../components/decide.md), a [checklist](../components/checklist.md) and [text for some readers](../components/audience.md).

## Find it, typos and all

Try `redirct`, with the mistake:

::search-field

Search runs in the browser. There is no service to pay for, and nobody sees what your readers type. [More about search](./search.md)

## A whole API from one file

An OpenAPI file becomes a page for every endpoint, with requests in seven languages. Readers can send one without leaving the page.

![A window with the address, the key and the body of a request, and room for the answer](../images/feature-request.png){frame dark=../images/feature-request-dark.png}

[Open the example](https://pancakemd.com/demo/api/api/shipments/create-shipment/), or read [how to document an API](./api.md).

## Grow when you have to

::::tabs
:::tab[Every language]{icon=languages}
Readers switch and stay on the same page. What is not translated yet shows the original, with a line that says so. [Languages](./languages.md)

![A Dutch page of a help center, with the list of languages open](../images/feature-languages.png){frame dark=../images/feature-languages-dark.png}
:::
:::tab[Every version]{icon=history}
Older versions come from a git tag, so your repository has no copies of old pages. [Versions](./versions.md)

![An old page with a line that links to the current version, and the list of versions open](../images/feature-versions.png){frame dark=../images/feature-versions-dark.png}
:::
:::tab[A blog]{icon=newspaper}
A page with a date is a post. Lists, tags, authors and feeds follow by themselves. [Blog](./blog.md)

![A list of posts with their authors, dates and tags](../images/feature-blog.png){frame dark=../images/feature-blog-dark.png}
:::
::::

## Show what is new

Somebody who comes back to a page is told which parts changed since they read it. Their own browser remembers that. [Readers who come back](./navigation.md#readers-who-come-back)

Your reviewers get the same for a pull request, on a build of the site with every changed word marked. [Show what a change does](./publishing.md#show-what-a-change-does-to-the-site)

A new page, a blog, another language or a visitor counter is [one command away](./sections.md).

## Write without surprises

`pancakemd dev` shows a change as soon as you save. When something is wrong it shows where, and goes away when you fix it:

![The error screen: the message, the file, and the line with a wavy mark below the mistake](../images/feature-error.png){frame dark=../images/feature-error-dark.png}

A typing error in the text? Hold :kbd[Alt], click it in the browser and [change it there](./writing.md#change-a-text-in-the-browser), or paste a screenshot into it.

`pancakemd check --fix` [repairs](./checking.md) what has one clear answer:

```ansi file="../_terminal/fix.ansi#L1-L10" title="npx pancakemd check --fix"
```

`check --coverage` finds [what no page explains yet](./checking.md#what-no-page-explains-yet) and examples with names that your code no longer has, `check --search` the [pages that readers would not find](./search.md#see-what-readers-find), and `check --writing` the [words that your team does not use](./checking.md#one-tone-in-all-pages).

## Ready for people and for AI

:::columns
**People** get a dark theme, pages that [work with the keyboard](./accessibility.md), a page to [print](./print-offline.md), and the site [without internet](./print-offline.md#read-offline) if you like.

---

**Assistants** get every page as Markdown, an `llms.txt`, and [tools to search](./ai.md) your docs. You decide [who may read them](./ai.md#who-may-read-your-site).
:::

## Change any part

Every part of the page is a small file that you can add to or replace, also the header and the search window:

```tsx title="components/Footer.before.tsx"
export default function Thanks() {
	return <p class="thanks">Made in Twente.</p>;
}
```

Begin with [a colour](./styles.md). [Change a component](./components.md) when that is not enough.

:::cta[Seen enough?]
Your own site is four commands away.

[Get started](./start.md) [Look at whole example sites](../examples/index.md)
:::
