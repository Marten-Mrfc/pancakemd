import { paint, wordRanges } from "./search-ranges";

const NAME = "pc-search-arrival";
const SHOWN = 4000;
const FADE = 600;

/** Marks the words of the search that led to this page, for a few seconds or until the reader clicks. */
export function showArrival(key: string, signal: AbortSignal): void {
	const { path, matched } = JSON.parse(sessionStorage.getItem(key) ?? "{}") as { path?: string; matched?: string[] };
	sessionStorage.removeItem(key);
	const content = document.querySelector("main");
	if (path !== location.pathname || !matched || !content) {
		return;
	}
	paint(NAME, wordRanges(content, new Set(matched)));
	const root = document.documentElement;
	root.dataset.pcSearchArrival = "";
	let timer = setTimeout(fade, SHOWN);
	function fade() {
		clearTimeout(timer);
		root.dataset.pcSearchArrival = "fading";
		timer = setTimeout(() => {
			paint(NAME, []);
			delete root.dataset.pcSearchArrival;
		}, FADE);
	}
	document.addEventListener("pointerdown", fade, { once: true, signal });
}
