import { pageUpdated } from "pancakemd/client";
import { announce } from "./clipboard";

interface NavigateEvent extends Event {
	canIntercept: boolean;
	hashChange: boolean;
	downloadRequest: string | null;
	formData: FormData | null;
	navigationType: "push" | "replace" | "traverse" | "reload";
	destination: { url: string; sameDocument: boolean };
	signal: AbortSignal;
	scroll(): void;
	intercept(options: { precommitHandler?: () => Promise<void>; handler: () => Promise<void> }): void;
}

/** How many pages stay in memory. */
const KEPT = 20;
/** How long the pointer rests on a link before its page is fetched, in milliseconds. */
const REST = 50;
const ASSETS = "_pancakemd/";
/** Sent by the server, but made again by a script or needed only once. */
const NOT_FOR_NEXT = "script:not([type$=json]), meta[name=color-scheme], link[rel=expect]";
const RUNS = 'script:not([type]), script[type="module"], script[type="text/javascript"]';

const pages = new Map<string, Promise<Document>>();
/** The elements in the head that belong to the page and not to a script. */
let own: Element[] = [];
/** An address that has to open with a whole load. */
let direct = "";

/**
 * Takes over the steps between pages. A new document always starts empty, and Chrome shows that for a frame on some
 * computers, whatever the page does. Here the next page comes in while the old one is on the screen.
 */
export function followLinks(rules: Element): void {
	if (!("NavigationPrecommitController" in window) || !isKnown(document)) {
		return;
	}
	own = [...document.head.children].filter((element) => !element.matches(NOT_FOR_NEXT) && !element.hasAttribute("data-pc-later"));
	keepPrefetch(rules);
	(window as unknown as { navigation: EventTarget }).navigation.addEventListener("navigate", (event) => navigate(event as NavigateEvent));
	fetchAhead();
}

function navigate(event: NavigateEvent): void {
	const { destination, navigationType: type } = event;
	const to = new URL(destination.url);
	const isPush = type === "push" || type === "replace";
	if (!event.canIntercept || event.hashChange || event.downloadRequest !== null || event.formData || type === "reload") {
		return;
	}
	if (!isPage(to) || to.pathname === location.pathname || to.href === direct || (isPush && destination.sameDocument)) {
		return;
	}
	let next: Document | undefined;
	const open = () => {
		direct = to.href;
		location.assign(to);
	};
	const prepare = async () => {
		next = await load(to);
		await ready(next);
	};
	if (isPush && event.cancelable) {
		event.intercept({
			precommitHandler: () =>
				prepare().catch((error) => {
					// Afterwards, because ending this step would end the new one too.
					event.signal.aborted || setTimeout(open);
					throw error;
				}),
			handler: async () => {
				next && (await change(next, event));
			},
		});
		return;
	}
	event.intercept({
		handler: () =>
			prepare().then(
				() => next && !event.signal.aborted ? change(next, event) : undefined,
				() => event.signal.aborted || location.reload(),
			) as Promise<void>,
	});
}

/** Fetches a page and keeps it in memory. Fails for what is not a page of this site in this language and version. */
function load(to: URL): Promise<Document> {
	const key = to.pathname + to.search;
	let page = pages.get(key);
	if (!page) {
		page = read(to);
		page.catch(() => pages.delete(key));
	}
	pages.delete(key);
	pages.set(key, page);
	for (const old of [...pages.keys()].slice(0, -KEPT)) {
		pages.delete(old);
	}
	return page;
}

async function read(to: URL): Promise<Document> {
	const answer = await fetch(to.pathname + to.search);
	if (!answer.ok || answer.redirected || !answer.headers.get("content-type")?.includes("text/html")) {
		throw new Error(`${to.pathname} is not a page`);
	}
	const page = new DOMParser().parseFromString(await answer.text(), "text/html");
	if (!isKnown(page) || !isSameSite(page)) {
		throw new Error(`${to.pathname} needs a whole load`);
	}
	// Without scripts these would be elements of the page, also their styles.
	for (const element of page.querySelectorAll("noscript")) {
		element.remove();
	}
	return page;
}

/** Waits for something that only happens when a document loads. A script that also asks for `readyState` knows that it can be late. */
const NEEDS_LOAD = /DOMContentLoaded|addEventListener\(\s*["'`]load["'`]|\bonload\b/;

/**
 * A script that is not of PancakeMD, such as one that counts visits, may expect that every page loads. The counter
 * that Cloudflare adds to the pages it serves does not: it listens to the steps itself.
 */
function isKnown(page: Document): boolean {
	const title = page.querySelector("head > title");
	const isForeign = (script: HTMLScriptElement) => {
		const src = script.getAttribute("src");
		if (src !== null) {
			return !src.includes(ASSETS) && !script.hasAttribute("data-cf-beacon");
		}
		const isLate = title && script.parentElement === page.head && title.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING;
		if (NEEDS_LOAD.test(script.text) && !script.text.includes("readyState")) {
			return true;
		}
		return isLate && !script.text.startsWith("navigator.serviceWorker");
	};
	return Boolean(title && page.getElementById("pc-end")) && !Array.from(page.querySelectorAll<HTMLScriptElement>(RUNS)).some(isForeign);
}

/** Another language has other texts in its scripts. Another main script means that the site was published again. */
function isSameSite(page: Document): boolean {
	const factsOf = (from: Document) => {
		const { lang, dir, dataset } = from.documentElement;
		return [lang, dir, dataset.pcBase, from.querySelector('script[src$="/client.js"]')?.getAttribute("src")].join();
	};
	return factsOf(page) === factsOf(document);
}

/** Waits for the scripts and stylesheets that this document does not have yet. */
async function ready(next: Document): Promise<void> {
	const scripts = Array.from(next.head.querySelectorAll('script[type="module"][src]'), (script) => import(new URL(script.getAttribute("src") as string, location.href).href));
	const known = new Set(own.map((element) => element.outerHTML));
	const styles = [...next.head.querySelectorAll('link[rel="stylesheet"]')].filter((link) => !known.has(link.outerHTML)).map((link) => {
		const copy = document.importNode(link, true) as HTMLLinkElement;
		own.push(copy);
		return new Promise((resolve) => {
			copy.onload = copy.onerror = resolve;
			document.head.append(copy);
		});
	});
	await Promise.all([...scripts, ...styles]);
}

async function change(next: Document, event: NavigateEvent): Promise<void> {
	const [wasHome, isHome] = [document, next].map((page) => page.querySelector("[data-pc-layout=home]") !== null);
	const update = () => {
		replace(next);
		event.scroll();
	};
	if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || hasNoTransitions()) {
		update();
	} else {
		const types = ["pc-page", ...(wasHome === isHome ? [] : ["pc-home"]), ...(wasHome && !isHome ? ["pc-lift"] : [])];
		const transition = document.startViewTransition({ update, types } as unknown as ViewTransitionUpdateCallback);
		transition.ready.catch(() => {});
		await transition.updateCallbackDone;
	}
	announce(document.title);
}

function replace(next: Document): void {
	document.dispatchEvent(new CustomEvent("pancakemd:leave"));
	for (const { name, value } of next.documentElement.attributes) {
		document.documentElement.setAttribute(name, value);
	}
	const coming = [...next.head.children].filter((element) => !element.matches(NOT_FOR_NEXT));
	const names = new Set(coming.map((element) => element.outerHTML));
	const stay = own.filter((element) => names.has(element.outerHTML) || void element.remove());
	const there = new Set(stay.map((element) => element.outerHTML));
	const added = coming.filter((element) => !there.has(element.outerHTML)).map((element) => document.importNode(element, true));
	document.head.append(...added);
	own = [...stay, ...added];
	// A copy, because a video from another document would never load.
	document.body.replaceWith(document.importNode(next.body, true));
	for (const script of document.body.querySelectorAll(RUNS)) {
		const copy = document.createElement("script");
		for (const { name, value } of script.attributes) {
			copy.setAttribute(name, value);
		}
		copy.textContent = script.textContent;
		script.replaceWith(copy);
	}
	pageUpdated();
}

/** A site can turn the transitions off with `@view-transition { navigation: none }`. */
function hasNoTransitions(): boolean {
	const isOff = (rule: CSSRule): boolean => (rule as CSSRule & { navigation?: string }).navigation === "none" || [...((rule as CSSGroupingRule).cssRules ?? [])].some(isOff);
	return [...document.styleSheets].some((sheet) => {
		try {
			return [...sheet.cssRules].some(isOff);
		} catch {
			return false;
		}
	});
}

function isPage({ origin, pathname }: URL): boolean {
	return origin === location.origin && pathname.startsWith(document.documentElement.dataset.pcBase ?? "/") && !/\.(?!html$)[^/]*$/.test(pathname);
}

/** Chrome would prepare whole documents that are not used any more. Fetching ahead on a phone stays. */
function keepPrefetch(rules: Element): void {
	const { prefetch } = JSON.parse(rules.textContent ?? "{}") as { prefetch?: unknown };
	const script = document.createElement("script");
	script.type = "speculationrules";
	script.textContent = JSON.stringify({ prefetch });
	rules.replaceWith(script);
}

/** Fetches a page while the pointer is on its way to a click. */
function fetchAhead(): void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const fetchFor = (target: EventTarget | null, wait: number) => {
		clearTimeout(timer);
		const link = (target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
		if (!link || link.target || link.download || !isPage(new URL(link.href)) || link.pathname === location.pathname) {
			return;
		}
		timer = setTimeout(() => void load(new URL(link.href)).then(ready).catch(() => {}), wait);
	};
	const isSaving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
	isSaving || document.addEventListener("pointerover", ({ target }) => fetchFor(target, REST), { passive: true });
	document.addEventListener("pointerdown", ({ target }) => fetchFor(target, 0), { passive: true });
	document.addEventListener("focusin", ({ target }) => isSaving || fetchFor(target, REST));
}
