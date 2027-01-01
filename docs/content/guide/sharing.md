---
title: Share a theme
description: Put your components, styles and options in a package, and use them on every site with one line.
seoTitle: "Share a docs theme between sites | PancakeMD"
seoDescription: "Put components, styles, a logo and options in one package or folder, and give every documentation site of your company the same look with one line."
keywords: [extends, package, preset, design system, company, monorepo, npm]
---

A second site needs the same look. Name the folder or package that has it:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	extends: "@acme/docs-theme",
});
```

The site gets every component, style, script and icon in there, and options such as the logo and the footer. It can still change any of it.

## Make a shared folder

Say that all sites of Acme need the same logo, green, font and a line above the footer, and a `<Support />` component. Put this next to your sites:

:::files
- acme-docs-theme/
  - package.json
  - pancakemd.config.json Options for every site
  - logo.svg
  - components/ The same as in a site
    - Footer.before.tsx
    - Support.tsx
    - theme.css
    - fonts/
      - acme.woff2
:::

::::code-group[Files of the theme]
```css title="components/theme.css"
@font-face {
	font-family: "Acme";
	src: url("./fonts/acme.woff2") format("woff2");
	font-display: swap;
}

:root {
	--pc-accent: light-dark(#0a7d5c, #4cc9a0);
	--pc-font: "Acme", system-ui, sans-serif;
}

.support {
	border-top: 1px solid var(--pc-border);
	padding-top: 1rem;
}

.legal {
	padding: 1rem 2rem;
	color: var(--pc-muted);
}
```

```tsx title="components/Support.tsx"
import type { ComponentProps } from "pancakemd";

export default function Support({ team }: ComponentProps) {
	return (
		<p class="support">
			Stuck? Write to <a href={`mailto:${team}@acme.example`}>the {String(team)} team</a>.
		</p>
	);
}
```

```tsx title="components/Footer.before.tsx"
export default function LegalLine() {
	return <p class="legal">Internal documentation of Acme.</p>;
}
```

```json title="pancakemd.config.json"
{
	"logo": "./logo.svg",
	"links": [{ "label": "Acme", "href": "https://acme.example" }],
	"footer": { "text": "© Acme" }
}
```

```json title="package.json"
{
	"name": "@acme/docs-theme",
	"version": "1.0.0",
	"files": ["components", "pancakemd.config.json", "logo.svg"],
	"peerDependencies": {
		"pancakemd": "*"
	}
}
```
::::

Nothing has to be built. An address in the styles that starts with a dot, such as `./fonts/acme.woff2`, is published with the site.

## Use it from the folder

`extends` takes a path, so a site next to the folder can use it at once:

```ts title="pancakemd.config.ts"
export default defineConfig({
	extends: "../acme-docs-theme",
});
```

While `pancakemd dev` runs, a change in that folder shows in the browser as if it were in the site. For a repository with several sites this is all you need.

## Publish it as a package

Are the sites in different repositories? Run `npm publish` in the folder. In each site, run `npm install @acme/docs-theme` and use that name in `extends`.

## Options for every site

These options can be in the `pancakemd.config.json` of a theme: `logo`, `look`, `links`, `footer`, `announcement`, `head`, `assistants` and `code`. The others are about one site, such as its title, and give a warning.

What a site sets itself wins, for each option as a whole: a site with its own `links` shows only those. To leave something out, a site sets it to nothing, as in `links: []`, `footer: {}`, `logo: ""` or `announcement: ""`.

Paths start from the theme. A logo that starts with a slash, such as `/logo.svg`, is a file in the content folder of each site. The file is always JSON, because then reading the options of a package never runs its code.

## Share sections

A folder `sections` in the theme holds pages that `npx pancakemd add` can [copy into a site](./sections.md). Each page or folder in it is one section:

:::files
- acme-docs-theme/
  - sections/
    - incident.md `npx pancakemd add incident`
    - blog/ Instead of the blog of PancakeMD
      - index.md
      - first-post.md
:::

`{{today}}` in a page becomes the day on which somebody adds it. The copy belongs to the site, so a later change in the theme does not reach it. What has to stay the same everywhere goes in a component, which the page can use.

Do you publish the theme? Then add `sections` to `files` in its `package.json`.

## Change one thing in a site

A file in the site wins over the same file in the theme. To keep what the theme does and add to it, import it from there:

```tsx title="components/Support.tsx"
import type { ComponentProps } from "pancakemd";
import Base from "@acme/docs-theme/components/Support";

export default function Support(props: ComponentProps) {
	return (
		<div class="box">
			<Base {...props} />
		</div>
	);
}
```

`npx pancakemd eject Support` writes this file for you. Styles add up: those of the theme win over the defaults, and those of the site over both.

## More than one theme

```ts title="pancakemd.config.ts"
export default defineConfig({
	extends: ["@acme/docs-theme", "@acme/api-parts"],
});
```

When two have a file with the same name or set the same option, the last one wins. A theme does not read `extends` itself, so name every one that a site needs.

## Before you share

- Install a theme only when you trust who made it. Its components run on your computer during the build, and its scripts in the browser of your readers.
- Its styles and scripts load on every page, so keep large ones out.
- Add to a default component rather than [copying it](./components.md#start-from-a-full-copy). Otherwise all your sites stop getting updates of it.
