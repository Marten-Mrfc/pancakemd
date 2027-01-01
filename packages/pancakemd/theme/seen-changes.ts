import { t } from "pancakemd/client";
import { announce } from "./clipboard";

const KEY = "pc-seen";
/** Pages that the browser remembers. Each takes about as much as a sentence. */
const PAGES = 100;
/** Letters of a changed part that a screen reader says. */
const SPOKEN = 200;
/** What scripts change while somebody reads, so it says nothing about the text. */
const MOVING = "button, input, select, textarea, output, svg, script, style, .pc-sr, [hidden]:not([hidden='until-found'])";

/** When each page was read, with a short mark for each block of it. */
type Visits = Record<string, [read: number, marks: string]>;

/** Remembers this visit, and shows what is different from the last one when the page was changed in between. */
export async function compareVisit(updated: number, styles: () => Promise<void>, signal: AbortSignal): Promise<void> {
	const blocks = [...document.querySelectorAll<HTMLElement>(".pc-content > *")].map((block) => ({ block, mark: markOf(block) })).filter(({ mark }) => mark);
	const visits = read();
	const last = visits[location.pathname];
	visits[location.pathname] = [Date.now(), blocks.map(({ mark }) => mark).join(" ")];
	write(visits);
	if (!last || !(updated > last[0]) || signal.aborted) {
		return;
	}
	const known = new Set(last[1].split(" "));
	const changed = blocks.filter(({ mark }) => !known.has(mark)).map(({ block }) => block);
	if (changed.length === 0) {
		return;
	}
	await styles();
	if (!signal.aborted) {
		show(changed, last[0], signal);
	}
}

function show(changed: HTMLElement[], read: number, signal: AbortSignal): void {
	const date = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: "long" }).format(read);
	const message = t("seen", { count: changed.length, date });
	const box = document.createElement("div");
	const text = document.createElement("p");
	const next = document.createElement("button");
	const close = document.createElement("button");
	box.className = "pc-seen";
	text.textContent = message;
	next.type = close.type = "button";
	next.className = "pc-seen-next";
	next.textContent = t("seen.show");
	close.className = "pc-seen-close";
	close.ariaLabel = t("assist.close");
	box.append(text, next, close);
	changed.forEach((block) => block.setAttribute("data-pc-new", ""));
	const stop = () => {
		box.remove();
		changed.forEach((block) => block.removeAttribute("data-pc-new"));
	};
	let at = 0;
	next.addEventListener("click", () => {
		const block = changed[at++ % changed.length] as HTMLElement;
		const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
		block.scrollIntoView({ block: "center", behavior: isCalm ? "instant" : "smooth" });
		announce((block.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, SPOKEN));
		next.hidden = changed.length === 1;
		next.hidden && close.focus({ preventScroll: true });
		next.textContent = t("seen.next");
	});
	close.addEventListener("click", stop);
	signal.addEventListener("abort", stop);
	// First in the text, so that the keyboard comes here before the page that it is about.
	(document.querySelector("main") ?? document.body).prepend(box);
	announce(message);
}

/** A few letters that change with the text. Two texts with the same letters are very rare, and then one change is missed. */
function markOf(block: HTMLElement): string {
	const copy = block.cloneNode(true) as HTMLElement;
	copy.querySelectorAll(MOVING).forEach((part) => part.remove());
	const text = (copy.textContent ?? "").replace(/\s+/g, "");
	let hash = 7;
	for (let i = 0; i < text.length; i++) {
		hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
	}
	return text && (hash >>> 0).toString(36);
}

function read(): Visits {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Visits;
	} catch {
		return {};
	}
}

function write(visits: Visits): void {
	const kept = Object.entries(visits).sort((a, b) => b[1][0] - a[1][0]).slice(0, PAGES);
	try {
		localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
	} catch {
		// Without room or permission, the next visit is a first one again.
	}
}
