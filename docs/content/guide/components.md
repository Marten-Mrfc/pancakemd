---
title: Change a component
description: Add to a part of the page, replace it, or write a component of your own.
seoTitle: "Customise the theme with components | PancakeMD"
seoDescription: "Replace one part of the documentation theme with a file of your own, add to it, or write a new component in TSX."
keywords: [override, swizzle, slots, customize, tsx, jsx, eject, layout, header, footer]
---

The whole site is made of small components. A file in `components/` with the same name as one of them changes that one, and only that one. You do not copy the theme, so everything you leave alone keeps getting updates.

Start at the top of this table. The less you replace, the less you have to maintain.

| You want | Add |
|---|---|
| [Another look](./styles.md#one-component) | `components/Aside.css` |
| [Something above or below a part](#add-to-a-part-of-the-page) | `components/Footer.before.tsx` |
| [Something around a part](#put-something-around-a-default) | `components/PageTitle.tsx`, which shows the default |
| [Other behaviour in the browser](./scripts.md) | `components/Tabs.client.ts` |
| [A part that is completely yours](#start-from-a-full-copy) | `components/Footer.tsx` |
| [A new block for your pages](#write-a-new-component) | `components/PriceTable.tsx` |

## The parts of the page

Point at a number to see the name of that part:

:::hotspots[The parts of a page]
![A page of a documentation site, with a sidebar, a title, text and a table of contents](../images/parts.png){dark=../images/parts-dark.png}

1. [30%, 2.5%] **Announcement**: one line above everything, from the config.
2. [45%, 8.5%] **Header**: the whole bar.
3. [8%, 8.5%] **Brand**: the logo and the name.
4. [67%, 8.5%] **Search**: the button. The window is made by `Search.client.ts`.
5. [97.5%, 8.5%] **ThemeToggle**: light or dark.
6. [15%, 23%] **Sidebar**: the pages of this section.
7. [21.2%, 19%] **SidebarEdge**: the button and the edge you can drag.
8. [37%, 20%] **PageTitle**: the title and the description.
9. [61%, 20%] **PageActions**: "Copy page" and its menu.
10. [48%, 37%] **Content**: your text.
11. [90%, 19%] **Toc**: the headings of this page.
:::

`Layout` puts these together, and there are more than fit on one picture:

| Where | Parts |
|---|---|
| In the head of the HTML | `Head`\*, `Meta` |
| Top | `Announcement`, `Header`, `Brand`, `VersionSwitch`, `HeaderNav`, `Search`, `LanguageSwitch`, `ThemeToggle`, `MobileMenu` |
| Left | `Sidebar`, `SidebarMore`\*, `SidebarEdge` |
| The page | `PageNotice`, `Breadcrumbs`, `PageTitle`, `PageActions`\*, `Content`, `Feedback`, `PageMeta`, `Pager`, `Comments` |
| Right | `Toc` |
| Bottom | `Footer`, `Analytics`\* |
| Instead of the page parts, with `layout: home` | `Home` |
| Not on the page, but in shared links | `SocialCard`\* |

\* You cannot put something before or after these, and neither for `Layout` itself. For tags in the head, use `Meta.after.tsx`.

`npx pancakemd eject` lists them in your terminal, with those you have changed.

## Add to a part of the page

Name the file after the part, with `.before` or `.after`. This puts a line under every page title:

```tsx title="components/PageTitle.after.tsx"
import type { LayoutProps } from "pancakemd";

export default function Reviewed({ page }: LayoutProps) {
	const { reviewed } = page.frontmatter;
	return reviewed ? <p class="reviewed">Checked on {String(reviewed)}</p> : null;
}
```

`reviewed` is a field of PancakeMD. Any other name at the top of a page works in the same way, such as `owner: Noor`. List yours in the config as `fields: ["owner"]`, and a typing error such as `onwer` is reported.

`npx pancakemd eject PageTitle.after` makes such a file. Styles and scripts for it go in `PageTitle.after.css` and `PageTitle.after.client.ts`, or in any other file in `components/`.

Two things to know: return one element for `PageTitle`, because there is one row for it. And a part that appears twice, such as `Brand` in the header and in the menu on phones, has your addition in both places.

## Put something around a default

```sh
npx pancakemd eject PageTitle
```

This makes a file that shows the default, with room for your changes. Here it gets a box, and the name of the section above it:

```tsx title="components/PageTitle.tsx" {2,8}
import type { LayoutProps } from "pancakemd";
import Default from "pancakemd/theme/PageTitle";

export default function PageTitle(props: LayoutProps) {
	return (
		<div class="title-box">
			<p>{props.page.category}</p>
			<Default {...props} />
		</div>
	);
}
```

The default inside it still gets updates.

## Write a new component

A component is a function that returns HTML. It looks like React, but it runs once, during the build. So there is no state, and there are no hooks.

::::code-group
```tsx title="components/Price.tsx"
import type { ComponentProps } from "pancakemd";

export default function Price(props: ComponentProps) {
	return (
		<p class="price">
			<strong>€ {String(props.amount)}</strong> {props.children}
		</p>
	);
}
```

```css title="components/Price.css"
.price strong {
	font-size: var(--pc-text-xl);
	color: var(--pc-accent-text);
}
```

```md title="content/plans.md"
<Price amount={12}>per month</Price>
```
::::

The name of the file is the name in your pages: `<Price>` or `:::price`. A file `PriceTable.tsx` is `<PriceTable />` or `:::price-table`.

- An attribute can hold an element: `<Price note={<em>excl. VAT</em>} />`. The component gets it as HTML, as `{props.note}`.
- The second argument has the site, the page and the files in `content/data/`: `Price(props, { site, page, data })`. [Data](./reuse.md#data) has an example.
- Another name for it in your pages goes in [`directives`](../reference/01-config.md#files): with `directives: { price: "PriceTable" }`, `:::price` makes a `PriceTable`.
- What has to move or react gets a [browser script](./scripts.md).

## Start from a full copy

```sh
npx pancakemd eject Footer --full
```

:::warning[You maintain it from now on]
A copy does not improve by itself. Take this way only when adding and wrapping cannot do it.
:::

When you [update PancakeMD](./updating.md), `upgrade` merges the changes in the default into your copy. By hand, this shows what is different, and the second command merges it:

```sh
npx pancakemd eject --diff
npx pancakemd eject --update
```

A copy uses helpers of the theme from `pancakemd/theme/lib/`. These stay the same in later versions, so your own components can use them too:

| Import from | What it has |
|---|---|
| `pancakemd/theme/lib/label` | `labelHtml` and `labelText`: the label of a directive, with its formatting or as plain text |
| `pancakemd/theme/lib/uid` | `uid`: an id that is unique on the page. `firstOnPage`: whether something is there for the first time |
| `pancakemd/theme/lib/html` | `parseHtml`, `attribute` and `plainText`: read the content of a component |
| `pancakemd/theme/lib/list` | `parseList`: read a Markdown list as a tree |
| `pancakemd/theme/lib/tones` | `TONES` and `toneOf`: the colours of asides and badges, with a warning for an unknown one |
| `pancakemd/theme/lib/clipboard` | `copy`, and `announce` to tell screen readers something |
| `pancakemd/theme/lib/client-tools` | `motion`, `onceVisible` and `remember`, for [scripts](./scripts.md) |

The package itself has these, which you import from `pancakemd`:

| Name | What it does |
|---|---|
| `component` | Shows another component inside yours, by its name |
| `raw`, `toHtml`, `Html` and `Fragment` | Put text that already is HTML in a page, turn content into HTML, the type of both, and a group without a tag around it |
| `once` | Makes HTML that is the same on every page a single time |
| `iconShape` and `similarIcon` | The drawing of an icon by name, and the closest name to a misspelled one |
| `pageMetadata`, `extraTags` and `translations` | What `Head` says about a page: title, picture and address, the tags from your config, and the other languages |
| `editHref` and `markdownHref` | The address to edit a page, and that of its Markdown copy |
| `scriptText` | A small function as text, for a script inside a page |

Any update can change the rest of the `theme/lib` folder. `eject --full` names what your copy uses of it. So look at the page with your copy after an update.

## Another layout

All parts get the same props: `site`, `page`, `content`, `sidebar`, `prev`, `next` and a few more that your editor lists. Only `Sidebar`, `SidebarMore` and `SocialCard` have their own.

In your own `Layout.tsx`, import parts from `pancakemd/components`. That gives you your version when you have one, and the default otherwise:

```tsx title="components/Layout.tsx"
import type { LayoutProps } from "pancakemd";
import { Content, Head, Header } from "pancakemd/components";

export default function Layout(props: LayoutProps) {
	return (
		<html lang="en">
			<Head {...props} />
			<body>
				<Header {...props} />
				<Content {...props} />
			</body>
		</html>
	);
}
```

## Help from your editor

Add a `tsconfig.json`, and your editor completes names and points out mistakes. The site builds without it.

```json title="tsconfig.json"
{ "extends": "pancakemd/tsconfig" }
```

To check from the command line as well, install `typescript` and run `npx tsc --noEmit`.

## Next

- [Browser scripts](./scripts.md): make a component do something
- [Share a theme](./sharing.md): use the same components on more than one site
