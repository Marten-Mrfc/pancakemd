---
title: Languages
description: Publish the site in more than one language, also when only some pages are translated.
seoTitle: "Multilingual documentation | PancakeMD"
seoDescription: "Publish documentation in more than one language, with a sidebar and search for each. Pages without a translation show the original."
keywords: [translate, translation, i18n, l10n, localization, rtl, hreflang]
searches: [translate, translation]
---

List the languages, the main one first:

```ts title="pancakemd.config.ts"
export default defineConfig({
	languages: ["en", "nl"],
});
```

Then put translated pages in a folder with the code of the language. Give each file the same name as the original:

:::files
- content/
  - index.md
  - guide/
    - 01-install.md
    - 02-first-page.md
  - nl/
    - index.md
    - guide/
      - 01-install.md Published at `/nl/guide/install/`
:::

The header gets a list of languages that keeps readers on the page they are on. Every language has its own sidebar and search.

[![A Dutch page of a help center, with the list of languages open](../images/feature-languages.png){frame dark=../images/feature-languages-dark.png}](https://pancakemd.com/demo/helpcenter/nl/)

[Open this site](https://pancakemd.com/demo/helpcenter/nl/), or see [how it is made](../examples/helpcenter.md).

`npx pancakemd add language nl` writes the option and starts the folder with your home page.

## Publish before everything is translated

A page that is not in `nl/` shows the original text under Dutch menus, with a notice above it. Links and images keep working, so translate in any order.

| The page says | When |
|---|---|
| "This page is not translated yet" | There is no file in the folder of the language |
| "The original has changed since it was translated" | Git has a newer commit for the original than for the translation |

[`npx pancakemd check --outdated`](./checking.md#pages-that-fell-behind) lists both kinds, so you know what to do next.

Images need no copy. A translation uses the original image, unless `nl/` has a file with the same path.

## A site in one other language

Set only that language: `languages: ["nl"]`. The pages then stand in `content/` itself. Do this also without a second language, because it decides how a screen reader pronounces your text and which quotation marks are used.

## Words of the interface

"On this page", "Search" and the other words come in English, Chinese (simplified), Dutch, French, German, Italian, Japanese, Portuguese (Brazilian) and Spanish. Native speakers have not read all of them, so [tell us](https://github.com/Marten-Mrfc/pancakemd/issues) when something sounds wrong.

Change a word, or add another language, with `text`:

```ts title="pancakemd.config.ts"
export default defineConfig({
	languages: ["en", { code: "sv", title: "Lyktan" }],
	text: {
		en: { toc: "Contents" },
		sv: { toc: "På den här sidan", search: "Sök", next: "Nästa" },
	},
});
```

Your editor completes the names. A text you leave out is shown in English, and `pancakemd build` says how many there are.

## Right to left

Arabic, Hebrew, Persian and other languages written from right to left turn the whole page around. Text that is not translated yet keeps its own direction.

## Search engines

With a [public address](./publishing.md#set-the-address), translated pages point to each other with `hreflang`. A page without a translation points to the original and stays out of the sitemap, so the same text is not listed twice.

## Options for a language

Write an object instead of the code to set more:

::options{from="../../../packages/pancakemd/src/types.ts#LanguageConfig"}
