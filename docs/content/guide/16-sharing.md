---
title: Sharing a theme
description: Put your components, styles and options in a package, and use them on every site with one line.
---

When a second site needs the same look, move your `components/` folder into a package. The other sites name it in their config:

```ts title="pancakemd.config.ts"
import { defineConfig } from "pancakemd";

export default defineConfig({
	extends: "@acme/docs-theme",
});
```

They get everything in that folder: components, styles, browser scripts, icons and additions such as `Footer.before.tsx`. The package can also bring [options](#options-for-every-site), such as the logo and the footer. A site can still change any of it.

## Make a package

Suppose all sites of Acme need the same logo and links, the same green, their own font, a line above the footer and a `<Support />` component. The package is one folder:

:::files
- acme-docs-theme/
  - package.json
  - pancakemd.config.json
  - logo.svg
  - components/
    - Footer.before.tsx
    - Support.tsx
    - theme.css
    - fonts/
      - acme.woff2
:::

Nothing has to be built. The `package.json` only says what to publish:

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

Styles can point to a font or picture beside them. The address starts with a dot, and PancakeMD publishes the file with the site:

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

The components are the same as in a site:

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

## Options for every site

Options that are the same everywhere go in a `pancakemd.config.json` next to the `package.json`:

```json title="pancakemd.config.json"
{
	"logo": "./logo.svg",
	"links": [{ "label": "Acme", "href": "https://acme.example" }],
	"footer": { "text": "© Acme" }
}
```

A package can set `logo`, `look`, `links`, `footer`, `announcement`, `head`, `assistants` and `code`. The other options are about one site, such as its title and its folders. In a package they give a warning and do nothing.

What a site sets in its own config wins, for each option as a whole: a site with its own `links` shows only those. To leave something out, a site sets it to nothing, as in `links: []`, `footer: {}`, `logo: ""` or `announcement: ""`.

Paths to a logo or an editor theme start from the package. A logo that starts with a slash, such as `/logo.svg`, is a file in the content folder of each site.

The file is always JSON, not TypeScript. That way, reading the options of a package never runs its code.

## Try it before you publish

`extends` also takes a folder, so a site next to the package can use it right away:

```ts title="pancakemd.config.ts"
export default defineConfig({
	extends: "../acme-docs-theme",
});
```

While `pancakemd dev` runs, a change in that folder shows in the browser at once, just like a change in the site. This is also enough for a repository with several sites. They can share a folder that is never published.

When it is ready, publish it with `npm publish`, install it in the other sites with `npm install @acme/docs-theme`, and use its name in `extends`.

## Change something from a package

A file in the site wins over the same file in the package. To keep what the package does and add to it, import it from there:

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

`npx pancakemd eject Support` writes this file for you.

Styles add up. Those of the package win over the defaults, and those of the site win over both, so nobody needs `!important`.

## More than one package

```ts title="pancakemd.config.ts"
export default defineConfig({
	extends: ["@acme/docs-theme", "@acme/api-parts"],
});
```

When two packages have a file with the same name or set the same option, the last one wins. A package does not read `extends` itself, so name every package that a site needs.

## Good to know

- Install a package only when you trust who made it. Its components run on your computer during the build, and its scripts run in the browser of your readers.
- The styles and scripts of a package load on every page, so keep large ones out.
- A package with full copies of default components stops following updates of PancakeMD. Add to a default instead, as in [changing components](./06-components.md).
