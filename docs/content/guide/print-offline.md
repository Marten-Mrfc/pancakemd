---
title: Print and offline
description: Let readers save the docs as a PDF, and read them without a connection.
seoTitle: "Docs as a PDF and offline | PancakeMD"
seoDescription: "Let readers save the whole documentation as a PDF, or read it in the browser without a connection."
keywords: [pdf, print, pwa, offline, download, service worker, airplane]
searches: [pdf, offline]
---

Both are one line in the config, and off until you turn them on:

```ts title="pancakemd.config.ts"
export default defineConfig({
	printPage: true,
	offline: true,
});
```

## Print or save as PDF

`printPage` makes one page with all others in it, at `/print/`, in the order of the sidebar. Open it from the menu beside **Copy page**, print it, and pick "Save as PDF" as the printer. Links from one page to another still work in the PDF. [This site has one](https://pancakemd.com/print/), and so does [a handbook](https://pancakemd.com/demo/handbook/print/).

A single page can be printed without this option. Menus are left out, and closed blocks are open. 1,000 pages add about a second to the build.

## Read offline

With `offline`, the browser of a reader downloads the whole site on the first visit, and shows that copy when there is no connection. Online, it always asks for the current page first. After a new build it only downloads what changed.

A site of 1,000 pages is a download of about 8 MB, and takes 45 MB on the reader's device. Videos and the print page are left out. Turn it on for docs that people need in a server room, on a train or at a customer. For other sites it costs more than it gives.

## Reader feedback

"Was this page helpful?" and comments have [a page of their own](./feedback.md).
