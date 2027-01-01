# Contracts

What every part of PancakeMD agrees on: how a component is made up, what a site can replace, and how large and slow things may get. Read it before you add or change a component.

## 1. One component, up to three files

```text
theme/
  Tabs.tsx          structure, runs at build time
  Tabs.css          styles, in the components layer
  Tabs.client.ts    behaviour, only if needed
```

A user's `components/` folder works the same way, with no configuration:

| The user adds | Result |
|---|---|
| `components/Tabs.tsx` | Replaces the structure. Theme CSS and behaviour stay. |
| `components/Tabs.css` | Added after the theme's styles, and wins. |
| `components/Tabs.client.ts` | Replaces the behaviour. |
| `components/PriceTable.tsx` | A new component, `<PriceTable />` or `:::price-table`. |
| `components/Footer.before.tsx`, `.after.tsx` | Added around a layout part, which stays as it is. |
| `components/PageMeta.client.ts` with `export default null` | Does not tell readers who come back what changed. |
| `components/brand.css`, `components/x.client.ts` | Loaded on every page. Any lowercase name works. |

Consequence for authors of theme components: **the attributes and classes that behaviour relies on are public.** Older ones are `.pc-*` classes; use `data-pc-*` for new hooks. Keep them stable and list them on the component's docs page.

## 2. Wrapping instead of replacing

An override can import the original and put something around it:

```tsx
import type { LayoutProps } from "pancakemd";
import Default from "pancakemd/theme/Footer";

export default function Footer(props: LayoutProps) {
	return (
		<>
			<p>Sponsored by our users.</p>
			<Default {...props} />
		</>
	);
}
```

- Every layout part gets the same `LayoutProps`, except `Sidebar`, which gets `items` and is rendered once per section.
- Theme components reach each other through `pancakemd/components`, never by a direct import. Otherwise an override is ignored. Parts are named exports; for anything else use `component("Code")`.
- A new layout part is added to the named exports and `LAYOUT_PARTS` in `src/components.ts`. Content cannot use layout parts as tags and gets a warning.
- `Name.before.tsx` and `Name.after.tsx` work for the parts that `hasSlots` in `src/components.ts` allows. They get `LayoutProps`, also around `Sidebar`, where they are rendered for every page while the sidebar itself is rendered once.
- `extends` names packages, or folders, that have a `components/` folder. Order for every kind of file: theme, packages in the order of the list, the site. Options come from a `pancakemd.config.json` in the package, only the ones in `SHARED` of `src/package-config.ts`, and each option of the site wins as a whole. Packages are not read recursively, and their `pancakemd` imports always resolve to the site's own copy.
- A package can have `sections/`, which `pancakemd add` copies from. A copy belongs to the site and gets no updates, so what has to stay equal is a component. There are no plugins with code that runs in the build: `components/`, options and sections cover what those are for, and the engine stays free to change.
- `tests/site/contract.test.ts` wraps and copies every default component and script, and fails when a page changes or a wrapper is not reached. A new option that shows a part must be on in its `everything()` site.
- Every component gets the render context (`site`, `page`, `slot`) as its second argument, also when nested in JSX.

## 3. Browser code

```ts
import { behavior } from "pancakemd/client";

export default behavior("[data-pc-tabs]", (root, { signal, reducedMotion }) => {
	root.addEventListener("click", onClick, { signal });
	return () => {};
});
```

- The returned cleanup function is optional. An error in one script is logged and does not stop the others.
- A user wraps a default with `import base from "pancakemd/theme/Tabs.client"` and `base.setup(root, context)`, or turns it off with `export default null`.
- Code that replaces page content (client navigation) calls `pageUpdated()` from `pancakemd/client`.
- In dev, content and component edits swap what became different, and style edits apply in place. A change outside of the regions (`data-pc-region`) is sent with the whole body. Script edits, and parts that come with a new inline script, reload the page.
- Setup runs once per matching element: on load, after a live edit replaced a region, and after the next page came in without loading a new document.
- `signal` is aborted when the element leaves the page. Pass it to every listener, observer wrapper and timer, so nothing leaks.
- `reducedMotion()` returns the current preference. Do not cache it.
- Never assume your code runs before first paint. If the state changes the layout (a synced tab, a chosen theme), it needs a tiny inline script or a CSS answer.
- State that should survive a live edit is keyed by the element's position or id, not by the element.

## 4. CSS layers

```css
@layer pc.reset, pc.tokens, pc.base, pc.layout, pc.components, pc.utilities;
```

With `extends`, `pc.package.p1`, `pc.package.p2` and so on come after these. A `url(./file)` in the CSS of a site or package publishes that file.

The build adds the layers, so theme files contain plain CSS. `theme/styles/{reset,tokens,base,utilities}.css` go in the layer of that name, the CSS of a layout part in `pc.layout`, and every other `Name.css` in `pc.components`.

User CSS is not in a layer, so it always wins, whatever its specificity. Rules for theme CSS:

- One class per element, prefix `pc-`, no ids, no `!important`. Use `:where()` for prose selectors.
- Use logical properties (`margin-inline`, `inset-block-start`), so right-to-left languages work later.
- No raw colours, durations or shadows outside the token file.
- Prefer container queries to viewport queries inside components. A card in a column is not a phone.

## 5. Tokens

Names are the public styling API. A user should be able to rebrand a site with one line.

```css
:root {
	--pc-accent: #0a7d5c;
}
```

| Group | Tokens |
|---|---|
| Brand | `--pc-accent`; derived from it: `--pc-accent-solid` (fill of a button), `--pc-on-accent` (text on that fill), `--pc-accent-text`, `--pc-accent-soft` |
| Surfaces | `--pc-bg`, `--pc-surface`, `--pc-raised`, `--pc-overlay`, `--pc-inset` |
| Text | `--pc-strong` (headings), `--pc-text`, `--pc-muted`, `--pc-faint`, `--pc-highlight` (behind marked text) |
| Lines | `--pc-border`, `--pc-border-strong`, `--pc-focus` |
| Tones | for each of `info`, `tip`, `success`, `warning`, `danger`, `note`, `special`: `--pc-<tone>`, `--pc-<tone>-text`, `--pc-<tone>-soft` |
| Type | `--pc-font`, `--pc-font-heading`, `--pc-font-mono`, `--pc-text-body`, `--pc-text-xs`, `-sm`, `-md`, `-lg`, `-xl`, `-2xl`, `-3xl`, `-4xl`, `--pc-leading` |
| Space | `--pc-space-1` … `--pc-space-12` on a 4 px base |
| Shape | `--pc-radius-s`, `--pc-radius`, `--pc-radius-l`, `--pc-shadow-1` … `--pc-shadow-3` |
| Layout | `--pc-sidebar-width`, `--pc-content-width`, `--pc-toc-width`, `--pc-header-height` |
| Motion | see section 6 |

The oldest names (`--pc-bg`, `--pc-surface`, `--pc-text`, `--pc-muted`, `--pc-accent`, `--pc-border`, `--pc-radius`) stay as they are. All tokens are in `theme/styles/tokens.css` and need no fallback. The page follows the system theme until `data-pc-theme="light"` or `"dark"` is on `<html>`. Under reduced motion the duration tokens become 1 ms.

Text on every surface needs 4.5:1 contrast, and lines or icons that carry meaning need 3:1, in both themes. Coloured text on a tinted box is where this usually fails: tint the box and colour the icon and title, but keep body text in `--pc-text`.

## 6. Motion

| Token | Value to start from | Use |
|---|---|---|
| `--pc-fast` | 120 ms | hover, press, focus |
| `--pc-normal` | 200 ms | open, close, move an indicator |
| `--pc-slow` | 320 ms | a panel or large area |
| `--pc-ease` | `cubic-bezier(0.2, 0, 0, 1)` | default |
| `--pc-ease-out` | `cubic-bezier(0, 0, 0, 1)` | something entering |
| `--pc-spring` | a `linear()` curve with a small overshoot | small confirmations only |

- Animate `transform`, `opacity` and `clip-path`. Height only for a disclosure the reader opened.
- Exits are a little shorter than entrances.
- One coordinated movement per action. Not five staggered ones.
- Content already on screen never animates in on scroll. Readers scan, and they search with the browser's own find.
- Everything interruptible: a second click reverses from where the motion is.
- Under reduced motion, state changes are instant or a short fade. Nothing loops, autoplays or moves in parallax.

## 7. Budgets

| Measure | Limit |
|---|---|
| Cold build at 1000 pages | no single feature adds more than 3% |
| Content edit, save to fresh HTML | median under 15 ms |
| Component edit, save to fresh HTML | median under 50 ms |
| JavaScript on a page with only text | 7 kB gzipped |
| JavaScript on the heaviest page | 16 kB gzipped |
| CSS on a page with only text | 10.5 kB gzipped |
| CSS on the heaviest page | 18 kB gzipped |
| Layout shift from our own components | 0 |

`bun bench/run.ts 1000 --compare main` runs both versions by turns, three times each, and shows the medians. If a feature needs more, say why in the pull request.

The benchmark exits with an error when a size is over its limit. It only reports the times, because they depend on how busy the machine is.

A page loads only the files it uses, so the total of all components says little about what a reader waits for. The benchmark shows it, without a limit.

The styles and scripts that most guides use some of (asides, cards, code, details, steps, tables, tabs, image zoom) are together in `Guide.css` and `Guide.js`. One file of 4 to 5 kB costs a reader on a slow phone less than five requests. The list is `GUIDE_PARTS` in `src/page-files.ts`. The generated API pages are not in the benchmark.

## 8. Formatted labels

`:::warning[Use **bold**]` has both a plain and a formatted title:

| Prop | Type | For |
|---|---|---|
| `props.label` | `string` | attributes, `aria-label`, ids. Plain text with the formatting removed. |
| `props.labelHtml` | `Html` | what the reader sees |

`props.labelHtml` is only set when the label has formatting, so write `props.labelHtml ?? props.label`. Labels of `kbd`, `cmd`, `var`, `icon`, `color`, `since` and `math` are never read as Markdown.

## 9. Diagnostics

Every warning has the same shape, whether it comes from Rust, a component or the config:

```ts
interface Diagnostic {
	level: "error" | "warning";
	code: string;
	message: string;
	file?: string;
	line?: number;
	hint?: string;
}
```

Codes are short and stable, such as `link/missing-page` or `component/unknown`. Components can report through `context.warn(message, hint)`; the line is added for them. The engine returns all its problems from `diagnostics()`, and the new ones after an edit in `update().diagnostics`.

**What the engine gives a page and a component**

| Data | Meaning |
|---|---|
| `slot.line`, `slot.file` | where the component was written; `file` only for included content |
| `heading.label` | the formatted heading as a fragment, when it differs from `heading.text` |
| `page.excerpt` | start of the first paragraph as plain text |
| `page.reading` | `{ words, minutes }` |
| `page.draft`, `page.titleSource` | draft marker; whether the title came from `frontmatter`, `heading` or `file` |
| `page.terms`, `page.glossary` | glossary terms used on the page; the whole glossary on pages with `<Glossary />` |
| `categories()` | top-level folders in order, with title, address, icon and badge |

Attributes are typed: `{start=50}` is a number, `{open=false}` a boolean, quoted values stay text. `href`, `src`, `poster`, `captions`, `image`, `img`, `before`, `after`, `light`, `dark`, `to` and `link` resolve like Markdown links, with the base path. A local image or video in `src` also gets `width` and `height`.

## 10. Text for agents and search

A component may lose its meaning when only its raw source is exported. Each interactive component therefore defines what its content is in plain Markdown. A wizard is a nested list, hotspots are an image and a numbered list, a comparison is two labelled images. The directive syntax was chosen so that the raw source already reads that way. Keep it so.

## 11. Interface text

No component contains words for the reader. They are in `src/i18n/en.ts`, with a Dutch version in `nl.ts` that TypeScript keeps complete.

```tsx
export default function Pager(props: LayoutProps, { t }: RenderContext) {
	return <span>{t("previous")}</span>;
}
```

- Browser code: `import { behavior, t } from "pancakemd/client"`. Write keys out in full there; a page only gets the texts its scripts mention.
- Values: `t("step.done", { number })`. Plurals: `"spoiler.blocks.one"` and `".other"`, read with `t("spoiler.blocks", { count })`.
- Dates and numbers: use `site.language.code` with `Intl`.
- Warnings for the author stay in English and stay in the component.
- A new text needs a line in both files. A site changes one with `text: { en: { toc: "Contents" } }`.
