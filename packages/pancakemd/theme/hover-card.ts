import { motion } from "./client-tools";

const CLOSE_MS = 180;
const GAP = 8;
const EDGE = 12;

let open: { link: HTMLElement; card: HTMLElement; at: DOMRect } | undefined;
let timer = 0;

export const isOpen = (link?: HTMLElement) => open !== undefined && (!link || open.link === link);

/** Runs after a moment, unless something else is asked for before that. */
export function later(run: () => void, wait: number): void {
	clearTimeout(timer);
	timer = window.setTimeout(run, wait);
}

/** Opens a card, an element with `popover="manual"`, at the line of the link that `y` is on. */
export function show(link: HTMLElement, card: HTMLElement, y?: number): void {
	clearTimeout(timer);
	if (open?.link === link) {
		return;
	}
	const before = open?.card.getBoundingClientRect();
	hide();
	// Inside code a card would become part of the text that readers copy.
	if (link.nextElementSibling !== card && !link.closest("pre")) {
		link.after(card);
	}
	const lines = [...link.getClientRects()];
	const line = lines.find((rect) => y !== undefined && y >= rect.top && y <= rect.bottom) ?? lines[0] ?? link.getBoundingClientRect();
	card.showPopover();
	open = { link, card, at: link.getBoundingClientRect() };
	const isAbove = place(card, line);
	const now = card.getBoundingClientRect();
	if (before) {
		const zoom = zoomOf(card);
		const from = `translate(${(before.left - now.left) / zoom}px, ${(isAbove ? before.bottom - now.bottom : before.top - now.top) / zoom}px)`;
		card.animate([{ transform: from }, { transform: "none" }], motion(card, "normal"));
	} else {
		card.animate([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }], motion(card, "normal", "ease-out"));
	}
	card.addEventListener("pointerenter", stay);
	card.addEventListener("pointerleave", leave);
	card.addEventListener("focusout", focusLeft);
	document.addEventListener("keydown", onKey);
	document.addEventListener("pointerdown", onPress);
	document.addEventListener("scroll", onScroll, { capture: true, passive: true });
	addEventListener("resize", close);
}

function hide(): void {
	if (!open) {
		return;
	}
	const { card } = open;
	open = undefined;
	card.removeEventListener("pointerenter", stay);
	card.removeEventListener("pointerleave", leave);
	card.removeEventListener("focusout", focusLeft);
	document.removeEventListener("keydown", onKey);
	document.removeEventListener("pointerdown", onPress);
	document.removeEventListener("scroll", onScroll, { capture: true });
	removeEventListener("resize", close);
	if (card.isConnected) {
		card.hidePopover();
	}
}

export function close(): void {
	clearTimeout(timer);
	hide();
}

const stay = () => clearTimeout(timer);
export const leave = () => later(close, CLOSE_MS);
export const isInCard = (target: EventTarget | null) => target instanceof Node && open?.card.contains(target) === true;
const focusLeft = (event: FocusEvent) => event.relatedTarget === open?.link || isInCard(event.relatedTarget) || close();
const onPress = (event: Event) => isInCard(event.target) || open?.link.contains(event.target as Node) || close();

function onKey(event: KeyboardEvent): void {
	if (event.key === "Escape") {
		dismiss();
	}
}

/**
 * A link that gets focus scrolls into view, and the event for that comes after its card has opened. WebKit even scrolls
 * after the focus event. So the card goes along with a link that has the focus, and closes when any other link moves.
 */
function onScroll(): void {
	if (!open) {
		return;
	}
	const { link, card, at } = open;
	const now = link.getBoundingClientRect();
	if (Math.abs(now.top - at.top) + Math.abs(now.left - at.left) <= 1) {
		return;
	}
	if (link !== document.activeElement || now.bottom < 0 || now.top > innerHeight) {
		dismiss();
		return;
	}
	open.at = now;
	place(card, link.getClientRects()[0] ?? now);
}

/** Closes the card, and gives the focus back to the link when it was inside. */
function dismiss(): void {
	if (open?.card.contains(document.activeElement)) {
		open.link.focus({ preventScroll: true });
	}
	close();
}

/** Safari knows `currentCSSZoom` since 26.4. */
const zoomOf = (card: HTMLElement) => card.currentCSSZoom ?? 1;

/** Below the link, or above it when the screen ends. Returns whether it is above. Inside a part with `zoom`, a length in a style is not a pixel of the screen. */
function place(card: HTMLElement, line: DOMRect): boolean {
	const zoom = zoomOf(card);
	const width = card.offsetWidth * zoom;
	const height = card.offsetHeight * zoom;
	const middle = line.left + line.width / 2;
	const left = Math.max(EDGE, Math.min(middle - width / 2, document.documentElement.clientWidth - width - EDGE));
	const isAbove = line.bottom + GAP + height > innerHeight - EDGE && line.top - GAP - height > EDGE;
	card.style.left = `${left / zoom}px`;
	card.style.top = `${(isAbove ? line.top - GAP - height : line.bottom + GAP) / zoom}px`;
	card.style.transformOrigin = `${(middle - left) / zoom}px ${isAbove ? "100%" : "0%"}`;
	return isAbove;
}
