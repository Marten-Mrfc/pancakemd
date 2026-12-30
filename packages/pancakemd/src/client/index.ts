import { type Texts, type Translate, translator } from "../i18n/text";

export type { TextKey } from "../i18n/text";

let translate: Translate | undefined;

/** Interface text in the language of the page. Write the key out in full, because the build looks for it in your script. */
export const t: Translate = (key, values) => {
	const texts = ((globalThis as { __pancakemdText?: Texts }).__pancakemdText ??= {});
	translate ??= translator(texts, globalThis.document?.documentElement.lang || "en");
	return translate(key, values);
};

export interface BehaviorContext {
	/** Aborts when the element leaves the page. Pass it to addEventListener and fetch so they clean up by themselves. */
	signal: AbortSignal;
	/** Whether the reader asks for less motion right now. Ask again each time, because it can change. */
	reducedMotion(): boolean;
}

export type BehaviorSetup<E extends Element = HTMLElement> = (element: E, context: BehaviorContext) => void | (() => void);

export interface Behavior<E extends Element = HTMLElement> {
	selector: string;
	setup: BehaviorSetup<E>;
}

/** Dispatched on document after page content was replaced, by a live edit or a client-side navigation. */
export const UPDATE_EVENT = "pancakemd:update";

/** Runs setup once for every element that matches, now and after later page updates. */
export function behavior<E extends Element = HTMLElement>(selector: string, setup: BehaviorSetup<E>): Behavior<E> {
	return { selector, setup };
}

const later = new Map<string, Promise<void>>();

/**
 * Gets a stylesheet of the theme that no page links, such as the one of the search box, and waits until it works.
 * A failed download also counts as ready: without styles is better than not at all.
 */
export function loadStyles(name: string): Promise<void> {
	let ready = later.get(name);
	if (!ready) {
		ready = new Promise((resolve) => {
			const link = document.createElement("link");
			link.rel = "stylesheet";
			link.dataset.pcLater = "";
			link.href = new URL(`${name}.css`, import.meta.url).href;
			link.addEventListener("load", () => resolve());
			link.addEventListener("error", () => {
				later.delete(name);
				link.remove();
				resolve();
			});
			document.head.append(link);
		});
		later.set(name, ready);
	}
	return ready;
}

/** Call after replacing page content: cleans up elements that left and sets up the new ones. */
export function pageUpdated(): void {
	document.dispatchEvent(new CustomEvent(UPDATE_EVENT));
}
