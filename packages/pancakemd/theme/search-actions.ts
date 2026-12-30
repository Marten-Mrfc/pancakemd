import type { RenderContext } from "pancakemd";
import { KEYS, NO_SLASH, hasSlash } from "./slash-key";

const LINKS = ".pc-actions-menu a, .pc-meta a, .pc-header .pc-site-links a";

type Translate = RenderContext["t"];

export interface Action {
	label: string;
	/** Goes to an address, or does something and may say what it did. */
	href?: string;
	run?: () => void | Promise<string>;
}

/**
 * What the reader can do from the search box. Any element with `data-pc-action="Label"` is added:
 * choosing it clicks that element.
 */
export function pageActions(t: Translate): Action[] {
	const actions: Action[] = [];
	const theme = document.querySelector<HTMLElement>(".pc-theme");
	if (theme) {
		const dark = theme.getAttribute("aria-pressed") === "true";
		actions.push({ label: dark ? t("search.action.light") : t("search.action.dark"), run: () => theme.click() });
	}
	const markdown = document.querySelector<HTMLLinkElement>('link[rel="alternate"][type="text/markdown"]')?.href;
	if (markdown) {
		actions.push({ label: t("search.action.copy"), run: () => copyFile(markdown, t("search.action.copied")) }, { label: t("search.action.markdown"), href: markdown });
	}
	for (const element of document.querySelectorAll<HTMLElement>("[data-pc-action]")) {
		actions.push({ label: element.dataset.pcAction || element.textContent.trim(), run: () => element.click() });
	}
	for (const link of document.querySelectorAll<HTMLAnchorElement>(".pc-switch-list a:not([aria-current])")) {
		const list = link.closest("nav")?.getAttribute("aria-label");
		const name = link.querySelector("span")?.textContent.trim() ?? link.textContent.trim();
		actions.push({ label: list ? `${list}: ${name}` : name, href: link.href });
	}
	for (const link of document.querySelectorAll<HTMLAnchorElement>(LINKS)) {
		actions.push({ label: link.getAttribute("aria-label") ?? link.textContent.trim(), href: link.href });
	}
	const isOn = hasSlash();
	actions.push({ label: t(isOn ? "search.action.slash.off" : "search.action.slash.on"), run: () => setSlash(!isOn) });
	const known = new Set<string>();
	return actions.filter(({ label, href }) => {
		const key = href ?? label;
		return !known.has(key) && known.add(key);
	});
}

async function copyFile(url: string, done: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`${response.status} for ${url}`);
	}
	await navigator.clipboard.writeText(await response.text());
	return done;
}

function setSlash(isOn: boolean): void {
	try {
		isOn ? localStorage.removeItem(NO_SLASH) : localStorage.setItem(NO_SLASH, "1");
	} catch {}
	document.querySelector(".pc-search-open")?.setAttribute("aria-keyshortcuts", hasSlash() ? `${KEYS} /` : KEYS);
}
