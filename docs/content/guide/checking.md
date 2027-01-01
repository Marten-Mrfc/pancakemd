---
title: Keep your docs right
description: Find broken links and mistakes before your readers do, and pages that fell behind your code.
seoTitle: "Find broken links in Markdown docs | PancakeMD"
seoDescription: "Check documentation for broken links, missing pictures and outdated pages with one command, repair what is clear, and run it on every pull request."
keywords: [broken links, lint, linter, ci, pull request, outdated, quality, test, github actions]
searches: [broken links, dead links]
---

```sh
npx pancakemd check
```

This reads every page and reports what is wrong, without building the site:

```ansi file="../_terminal/check.ansi" title="npx pancakemd check"
```

It finds broken links, missing pictures, misspelled components and options, skipped headings, images without a description, and examples in JSON or YAML that would fail when a reader copies them. The code behind each message leads to [what it means](../reference/08-problems.md).

The next parts add checks for your words, your code and your search. Before a release, run all of them at once:

```sh
npx pancakemd check --all
```

## Let it repair

```sh
npx pancakemd check --fix
```

A mistake with one clear answer is repaired in your files, and each change is listed. That also works when you moved a page to another folder: the links to it follow. Commit first, so that `git diff` shows you what changed.

It never guesses. When two names are equally close, the mistake stays for you. [Everything it can repair](../reference/03-commands.md#repairs) is in the list of commands.

:::tip[Without leaving `dev`]
While `pancakemd dev` runs, press :kbd[k] to check every page and :kbd[f] to repair.
:::

## On every pull request

Each problem then shows beside its line, before anything goes online. The command fails when it finds one:

```yaml title=".github/workflows/check-docs.yml"
name: Check docs

on: pull_request

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - run: npm install
      - run: npx pancakemd check
```

`--skip image/no-alt,heading` leaves out what you do not mind, and `--only guide` reports about one folder. When you publish, `pancakemd build --strict` is the last gate: with a warning, the build fails and your old site stays online.

## One tone in all pages

Four people write, and one says `log in`, the next `sign in` and the third `login`. Agree on the words once:

```ts title="pancakemd.config.ts"
export default defineConfig({
	writing: {
		words: {
			"log in": "sign in",
			utilize: "use",
			Github: "GitHub",
			simply: "",
		},
		sentence: 30,
	},
});
```

```sh
npx pancakemd check --writing
```

It reports the words on the left, with what to write instead. An empty text means that the word can go. It also finds a word that stands there twice, and sentences that are longer than `sentence`, or than 35 words without that setting. `--fix` replaces the words, and leaves code, links and HTML alone.

## What no page explains yet

A new function is exported, the pull request is merged, and nobody writes about it. Name the files that your users import from:

```ts title="pancakemd.config.ts"
export default defineConfig({
	covers: "../src/index.ts",
});
```

```sh
npx pancakemd check --coverage
```

Now you get every exported name that no page mentions. It reads TypeScript, JavaScript, Python, Rust, Go, Ruby, Java and C#, and for another language you [give a pattern](../reference/01-config.md#checks-of-your-texts-covers). Write `@internal` in the comment above a name that is not for your users.

It also looks the other way around. When an example in TypeScript, JavaScript or Python imports a name that your package no longer exports, you get its line, and the name that it probably has now. Pages with `changelog`, `migrate` or `upgrade` in their file name may show old names.

## Links to other websites

```sh
npx pancakemd check --external
```

Other websites move without telling you. This asks each one whether the page is still there. Run it now and then rather than on every pull request, because a slow website is not a mistake of yours.

## Pages that fell behind

A page can have no mistakes and still be wrong, because the code changed and the text did not. Git knows when that happened:

```sh
npx pancakemd check --outdated
```

It reports pages that show code or options from a file that changed later than the page, and translations that are older than the original. So [take code from real files](./reuse.md#code): that is how it knows which page belongs to which code.

Read the page. When nothing has to change, write down the day you read it:

```md
---
title: Backups
reviewed: 2026-12-31
---
```

## Once a month

:::checklist[Docs that stay good]
- [ ] `check --all`: no page is behind its code, readers find each page by its name, everything new is explained, and no sentence got out of hand
- [ ] `check --external`: links to other websites work
- [ ] `check --old-site`: every address of the last version still leads somewhere
- [ ] `build --sizes`: no page became heavy
- [ ] Read the [answers of readers](./feedback.md), and repair the page with the most "no"
- [ ] Ask somebody new to follow the first page, and watch where they stop
:::
