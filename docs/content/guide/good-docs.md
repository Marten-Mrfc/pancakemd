---
title: Write docs that people read
description: What research says about how people read documentation, and a shape for each kind of page that you can copy.
seoTitle: "How to write good documentation: research and templates | PancakeMD"
seoDescription: "How people really read documentation, what that means for a page, and templates in Markdown for a tutorial, a how-to, a reference and a troubleshooting page."
keywords: [technical writing, style guide, templates, diataxis, tutorial, how-to, best practices]
---

People do not read docs. They look for one thing, take it and leave. A good page makes that easy.

## How people read

- **They scan.** [Eye tracking](https://www.nngroup.com/articles/how-people-read-online/) over 13 years, with more than 500 people, shows that reading a page from top to bottom is rare. Headings, first words and bold text decide where the eyes stop.
- **Many start with the code.** In [a study of developers with an unknown API](https://sigdoc.acm.org/cdq/how-developers-use-api-documentation-an-observation-study/), some copied an example within minutes and read only when it failed. Others read first. Both need an example that works as it is.
- **They look for their problem, not for a kind of page.** The same developers got lost between "Samples", "Recipes" and "Concepts". They wanted one place about sending a parcel.

## What that means for a page

1. **Put the answer first.** Begin with what to do or what it is. The reason comes after.
2. **Show a complete example early.** It can be copied and run without changes. If a reader has to fill something in, let them [fill it in on the page](../components/try.md).
3. **Write headings that say something.** "Change the port" helps somebody who scans. "Configuration" does not.
4. **Explain where it is needed.** A concept belongs beside the step that needs it, in two sentences. Link to the long version.
5. **Say what should happen.** After a step, tell what the reader sees now. That is how they know that they are still right.
6. **Repeat what is important.** Most readers come from a search and see one page.

## Pick the kind of page

Most pages that do not work try to do two things at once. Ask what the reader wants, and write only that page. The four kinds come from [Diátaxis](https://diataxis.fr).

| The reader thinks | Write | Start with |
|---|---|---|
| "I want to learn this" | A tutorial: one path, no choices, a result at each step | What they will have at the end |
| "I want to get this done" | A how-to: the steps for one goal | The shortest way that works |
| "What was that option called?" | A reference: complete, short, the same shape everywhere | The list |
| "Why is it like this?" | An explanation: how it fits together | The idea in one sentence |

You don't need a folder for each kind. Group pages by subject, as your readers do. This guide does that too: [a tutorial](./first-site.md), [an explanation](./how-it-works.md) and many how-tos stand under the same menu, and only the [reference](../reference/index.md) is apart.

## Templates

Copy one into a new file and replace the text.

::::tabs
:::tab[How-to]{icon=wrench}

````md
---
title: Move Lantern to another computer
description: Take your lamps and schedules along in five minutes.
---

```sh
lantern export > home.lamp
```

Copy `home.lamp` to the new computer, and run this there:

```sh
lantern import home.lamp
```

Your lamps are in the list again. The names and schedules came along.

## When a lamp is missing

Hold its button for five seconds, and run `lantern scan`.

## Next

- [Make a backup every night](./backups.md)
````

:::
:::tab[Tutorial]{icon=graduation-cap}

````md
---
title: Your first schedule
description: Make the porch lamp follow the sun, in ten minutes.
---

At the end, your lamp goes on at sunset by itself. You need one lamp
that [works already](./first-lamp.md).

<Steps>

1. Ask when the sun sets:

   ```sh
   lantern sun
   ```

   You see two times. The second one is sunset.

2. Write the schedule:

   ```sh
   lantern schedule porch --on sunset --off 23:00
   ```

   The lamp is now in `lantern list`, with a small sun behind it.

</Steps>

## What you made

A lamp that looks after itself. [All times you can use](./times.md)
is the place to go on.
````

:::
:::tab[Reference]{icon=list}

````md
---
title: Schedule options
description: Everything you can set for a schedule.
---

```yaml title="schedule.yml"
lamp: porch
on: sunset
off: "23:00"
```

:::fields
- `lamp` string, required: Name of the lamp or the group.
- `on` time, default `sunset`: When it goes on.
- `off` time: When it goes off. Without it, the lamp stays on.
:::
````

Made from your code it [cannot fall behind](./reuse.md#options).

:::
:::tab[Troubleshooting]{icon=life-buoy}

````md
---
title: A lamp does not answer
description: Find out why, starting with the cause that is most common.
---

:::wizard[What do you see?]
- Is the lamp on when you use the switch on the wall?
  - No → It has no power. Check the plug and the fuse.
  - Yes → Is it in `lantern list`?
    - No → Hold its button for five seconds, and run `lantern scan`.
    - Yes → It is too far away. Put it within ten metres, and try again.
:::
````

Use the words of the error message in the text. That is what people search for.

:::
:::tab[Explanation]{icon=lightbulb}

````md
---
title: How lamps find each other
description: Why Lantern needs no router, and what that means for distance.
---

Lamps pass messages on to each other. A lamp at the end of the garden
does not have to reach your computer, only the lamp before it.

## What that means for you

- More lamps make the network stronger.
- A lamp that is switched off at the wall cannot pass anything on.
````

:::
::::

## Which block for what

Plain text comes first. A block is for what text cannot do. A page full of coloured boxes has nothing that stands out.

| You want to | Use | Not |
|---|---|---|
| Stop somebody from losing data | [`:::danger`](../components/asides.md), once | Three warnings in a row |
| Show steps in order | [`<Steps>`](../components/steps.md) | A paragraph with "and then" |
| Let a reader pick their system | [`<Tabs>`](../components/tabs.md) | Tabs for text that people want to compare |
| Leave out what few need | [`:::details`](../components/details.md) | Hiding something that everybody needs |
| Compare options | [A table](../components/tables.md) | A list for each option |

The [overview of components](../components/index.md) has the rest.

## Sentences

| Instead of | Write |
|---|---|
| The configuration file can be found in… | The settings are in `lantern.yml`. |
| It is recommended to restart. | Restart Lantern. |
| You just have to click the button. | Click **Save**. |
| If the lamp is off, hold the button, which can be found… | Is the lamp off? Hold its button for five seconds. |
| Click *here* for more. | See *all times you can use*. |

Use "you", the present tense, and one idea in each sentence. Give a thing one name, and use that name everywhere. Leave out "easy" and "just": a reader who is stuck feels worse with them. Google's [style guide](https://developers.google.com/style/highlights) is a good one to follow for the rest. With more than one writer, let [`check --writing`](./checking.md#one-tone-in-all-pages) look after the words you agreed on.

## Before you publish a page

:::checklist[A page that is ready]{id=ready}
- [ ] The title says what the reader wants, in their words
- [ ] The first screen has the answer or the command
- [ ] You ran every command and every example yourself
- [ ] Each step says what you see when it worked
- [ ] The page links to the next thing to do
- [ ] `npx pancakemd check` finds nothing
:::

Then watch one person use it, without helping. You learn more from that than from reading it again yourself.
