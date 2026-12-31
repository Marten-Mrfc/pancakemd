---
title: Changing components
description: Replace a part, put something around it, or add your own.
seoTitle: "Customise the theme with components | PancakeMD"
seoDescription: "Replace one part of the documentation theme with a file of your own, add to it, or write a new component in TSX."
---

The whole site is made of small components, and a file in `components/` with the same name takes the place of the original. You do not copy the theme into your project, so everything you leave alone keeps getting updates.

| You add | What happens |
|---|---|
| `components/Aside.css` | Your styles are added to the default ones |
| `components/Aside.tsx` | Your HTML replaces the default |
| `components/Aside.client.ts` | Your browser script replaces the default |
| `components/PriceTable.tsx` | A new component, `<PriceTable />` or `:::price-table` |
| `components/Footer.before.tsx` | Something above a [part of the page](#add-to-a-part-of-the-page), which stays as it is |

Start with the first row of the table that does what you need. The less you replace, the less you maintain.

## A new component

A component is a function that returns HTML. It looks like React, but there is no React: it runs once, during the build.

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

```md
<Price amount={12}>per month</Price>
```

An attribute can hold an element, as in `<Price note={<em>excl. VAT</em>} />`. The component gets it as HTML, ready to use as `{props.note}`.

The second argument has the site and the current page: `Price(props, { site, page })`.

## Data in a file

Lists that do not belong in the text, such as prices or team members, can live in `content/data` as `.yml` or `.json`. Every component gets them by file name:

```yaml title="content/data/prices.yml"
- name: Basic
  price: 5
- name: Studio
  price: 12
```

```tsx title="components/Prices.tsx"
import type { ComponentProps, RenderContext } from "pancakemd";

export default function Prices(props: ComponentProps, { data }: RenderContext) {
	const prices = data.prices as { name: string; price: number }[];
	return <ul>{prices.map((plan) => <li>{plan.name}: €{plan.price}</li>)}</ul>;
}
```

The [team handbook](../examples/handbook.md) has a component like this, with its styles.

Open pages update when you save the file. The files are published too, like everything else in `content`.

## Add to a part of the page

To show something above or below a part of the page, name the file after that part with `.before` or `.after`. This puts a line under every page title:

```tsx title="components/PageTitle.after.tsx"
import type { LayoutProps } from "pancakemd";

export default function Reviewed({ page }: LayoutProps) {
	const { reviewed } = page.frontmatter;
	return reviewed ? <p class="reviewed">Checked on {String(reviewed)}</p> : null;
}
```

`npx pancakemd eject PageTitle.after` makes such a file. It works for every part in the [list below](#parts-of-the-page), except those marked there. Styles and scripts for it go in `PageTitle.after.css` and `PageTitle.after.client.ts`, or in any other file in `components/`.

Return one element for `PageTitle`; the title area gives each addition a single row. A part that appears twice, such as `Brand` in the header and in the menu on phones, has your addition in both places.

## Put something around a default

```sh
npx pancakemd eject PageTitle
```

This makes a file that shows the default, ready for your additions. Use it when `.before` and `.after` are not enough, for example to put a box around a part. Without a name, `eject` lists every component and what you have changed.

By hand it works the same: import the original from `pancakemd/theme/` and use it. This puts the title in a box with the name of the section:

```tsx title="components/PageTitle.tsx"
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

## Start from a full copy

```sh
npx pancakemd eject Footer --full
```

A copy no longer follows updates. After an upgrade, this shows what is different in the new default:

```sh
npx pancakemd eject --diff
```

A copy shares some code with the default theme, from `pancakemd/theme/lib/`. These parts keep working in later versions, and your own components can use them too:

| Import from | What it has |
|---|---|
| `pancakemd/theme/lib/label` | `labelHtml` and `labelText`: the label of a directive, with its formatting or as plain text |
| `pancakemd/theme/lib/uid` | `uid`: an id that is unique on the page. `firstOnPage`: whether something is there for the first time |
| `pancakemd/theme/lib/html` | `parseHtml`, `attribute` and `plainText`: read the content of a component |
| `pancakemd/theme/lib/list` | `parseList`: read a Markdown list as a tree |
| `pancakemd/theme/lib/tones` | `TONES` and `toneOf`: the colours of asides and badges, with a warning for an unknown one |
| `pancakemd/theme/lib/clipboard` | `copy`, and `announce` to tell screen readers something |
| `pancakemd/theme/lib/client-tools` | `motion`, `onceVisible` and `remember`, for [scripts](./07-scripts.md) |

Any update can change the rest of that folder. `eject --full` names what your copy uses of it, and `eject --diff` does not see changes there. So check a full copy after each update.

## Parts of the page

`Layout` puts these together:

| Where | Parts |
|---|---|
| In the head of the HTML | `Head`\*, `Meta` |
| Top | `Announcement`, `Header`, `Brand`, `VersionSwitch`, `HeaderNav`, `Search`, `LanguageSwitch`, `ThemeToggle`, `MobileMenu` |
| Left | `Sidebar`, `SidebarMore`\*, `SidebarEdge` |
| The page | `PageNotice`, `Breadcrumbs`, `PageTitle`, `PageActions`\*, `Content`, `Feedback`, `PageMeta`, `Pager` |
| Right | `Toc` |
| Bottom | `Footer` |
| Instead of the page parts, with `layout: home` | `Home` |
| Not on the page, but in shared links | `SocialCard`\* |

\* Has no `.before` and `.after`, and neither does `Layout` itself. For tags in the head, use `Meta.after.tsx`.

They receive the same props: `site`, `page`, `content`, `sidebar`, `prev`, `next` and a few more that your editor lists. Three get something else: `Sidebar` has only its `items`, and `SidebarMore` and `SocialCard` have their own.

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

To use the same parts on more than one site, [put them in a package](./16-sharing.md).

## Checking types in your editor

Add a `tsconfig.json`. It is only for your editor; the site builds without it.

```json title="tsconfig.json"
{ "extends": "pancakemd/tsconfig" }
```

To check your components from the command line as well, install `typescript` and run `npx tsc --noEmit`.
