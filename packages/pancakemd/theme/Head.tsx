import { type LayoutProps, once, raw } from "pancakemd";
import { Meta } from "pancakemd/components";
import { liftHome } from "./home-lift";
import { inline } from "./inline";
import { waitForPage } from "./page-ready";
import { applySidebarEdge } from "./sidebar-edge-state";
import { applyTheme } from "./theme-state";
import { addThemeTag } from "./theme-tag";

export default function Head(props: LayoutProps) {
	const { site } = props;
	return (
		<head>
			<meta charset="utf-8" />
			<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
			{once("head-scripts", () => [inline(applyTheme), inline(addThemeTag), inline(applySidebarEdge), inline(waitForPage), inline(liftHome), <noscript><meta name="color-scheme" content="light dark" /></noscript>, <style>{raw(TRANSITION)}</style>])}
			<Meta {...props} />
			{!site.dev && once("speculation", () => <script type="speculationrules">{raw(speculation(site.base, site.search))}</script>)}
			{site.offline && <script>{raw(`navigator.serviceWorker?.register("${site.root}sw.js")`)}</script>}
			{site.styles.map((href) => (
				<link rel="stylesheet" href={href} />
			))}
			{site.scripts.map((src) => (
				<script type="module" src={src} fetchpriority="low" />
			))}
		</head>
	);
}

/** In the page itself, because a page that opens before its stylesheet is applied would skip the transition with an error. */
const TRANSITION = "@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto;types:pc-page}}";

/** What a reader most likely opens next: the next page once its link is on a phone's screen or under the pointer, and the selected search result. */
const LIKELY = { eager: ".pc-pager-next", immediate: ".pc-search-option[data-pc-next]" };

/** Long lists, and pages with several groups of cards, are for choosing from: fetching all of it costs a reader more than it saves. A term opens a card, not a page. */
const MANY_LINKS = ".pc-term, .pc-cards ~ .pc-cards a, .pc-cards:has(~ .pc-cards) a, .pc-cards:has(> :nth-child(7)) a, :is(ul, ol, tbody):has(> :nth-child(9)) a";

/**
 * Lets the browser prepare a page while the pointer rests on its link. A phone has no pointer, so there it fetches the
 * pages behind links in the text once they are on the screen, without opening them: that takes little of its processor.
 * The links in the menu are too many for that. Browsers skip all of this when the reader saves data.
 */
function speculation(base: string, search: boolean): string {
	const pages = {
		and: [
			{ href_matches: `${base}*` },
			{ not: { href_matches: `${base}*.*` } },
			{ not: { selector_matches: "[target], [download], [aria-current=page], [href^='#']" } },
		],
	};
	const likely = Object.entries(LIKELY).filter(([eagerness]) => search || eagerness !== "immediate").map(([eagerness, selector]) => ({ where: { and: [{ selector_matches: selector }, ...pages.and] }, eagerness }));
	const inText = { and: [{ selector_matches: ".pc-main a" }, { not: { selector_matches: MANY_LINKS } }, ...pages.and] };
	const rules = { prerender: [{ where: pages, eagerness: "moderate" }, ...likely], prefetch: [{ where: inText, eagerness: "eager" }] };
	// The build looks for class names in a page to tell which styles and scripts it needs, and these are not elements.
	return JSON.stringify(rules).replaceAll("pc-", "pc\\u002d");
}
