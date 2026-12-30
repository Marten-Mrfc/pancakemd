import { behavior } from "pancakemd/client";
import { choose as shareChoice, onChoice } from "./choice";
import { motion } from "./client-tools";

const PAGE_EDGE = 24;

/** The open tab of each group, so a live edit does not close it. */
const open = new Map<string, number>();

export default behavior("[data-pc-tabs]", (group, { signal, reducedMotion }) => {
	const list = group.querySelector<HTMLElement>(":scope > .pc-tablist");
	const frame = group.querySelector<HTMLElement>(":scope > .pc-panels");
	const key = group.dataset.pcTabs ?? "";
	if (!list || !frame) {
		return;
	}
	const tabs = [...list.querySelectorAll<HTMLElement>(":scope > [role=tab]")];
	const panels = [...frame.querySelectorAll<HTMLElement>(":scope > .pc-tab")];
	const current = () => tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");

	function show(index: number, animate: boolean): void {
		const from = tabs[current()];
		const to = tabs[index];
		if (!to || !frame || from === to) {
			return;
		}
		const height = frame.offsetHeight;
		tabs.forEach((tab, i) => {
			tab.setAttribute("aria-selected", String(i === index));
			tab.tabIndex = i === index ? 0 : -1;
		});
		panels.forEach((panel, i) => {
			if (i === index) {
				panel.removeAttribute("hidden");
				panel.tabIndex = 0;
				return;
			}
			panel.removeAttribute("tabindex");
			panel.setAttribute("hidden", "until-found");
		});
		open.set(group.id, index);
		reveal(to);
		if (animate && from && !reducedMotion()) {
			slide(from, to);
			grow(frame, height);
		}
	}

	/** Choosing by hand: keeps the group in place on screen and tells the other groups with this key. */
	function choose(index: number): void {
		const top = group.getBoundingClientRect().top;
		show(index, true);
		const value = tabs[index]?.dataset.value;
		if (!key || !value) {
			return;
		}
		shareChoice(key, value);
		scrollBy({ top: group.getBoundingClientRect().top - top, behavior: "instant" });
	}

	function reveal(tab: HTMLElement): void {
		if (!list || list.scrollWidth <= list.clientWidth) {
			return;
		}
		const left = tab.offsetLeft - list.offsetLeft;
		const right = left + tab.offsetWidth;
		if (left < list.scrollLeft + PAGE_EDGE) {
			list.scrollTo({ left: left - PAGE_EDGE * 2 });
		} else if (right > list.scrollLeft + list.clientWidth - PAGE_EDGE) {
			list.scrollTo({ left: right - list.clientWidth + PAGE_EDGE * 2 });
		}
	}

	/** A link or the browser's own search can point into a panel that is closed. */
	function openTarget(): void {
		const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
		const index = panels.findIndex((panel) => target && panel.contains(target));
		if (index >= 0 && index !== current()) {
			show(index, false);
			target?.scrollIntoView();
		}
	}

	tabs.forEach((tab, i) => tab.addEventListener("click", () => choose(i), { signal }));
	panels.forEach((panel, i) => panel.addEventListener("beforematch", () => show(i, false), { signal }));
	list.addEventListener(
		"keydown",
		(event) => {
			const next = step(event.key, current(), tabs.length, getComputedStyle(list).direction === "rtl");
			if (next === undefined || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			event.preventDefault();
			choose(next);
			tabs[next]?.focus({ preventScroll: true });
		},
		{ signal },
	);
	if (key) {
		onChoice(key, signal, (value) => {
			if (tabs[current()]?.dataset.value !== value) {
				show(tabs.findIndex((tab) => tab.dataset.value === value), false);
			}
		});
	}
	addEventListener("hashchange", openTarget, { signal });

	const before = open.get(group.id);
	if (before !== undefined) {
		show(before, false);
	} else if (key) {
		(window as unknown as { pcTabs?: (group: HTMLElement) => void }).pcTabs?.(group);
	}
	openTarget();
});

export function step(key: string, index: number, count: number, rightToLeft: boolean): number | undefined {
	const forward = rightToLeft ? "ArrowLeft" : "ArrowRight";
	const back = rightToLeft ? "ArrowRight" : "ArrowLeft";
	if (key === forward) {
		return (index + 1) % count;
	}
	if (key === back) {
		return (index - 1 + count) % count;
	}
	if (key === "Home") {
		return 0;
	}
	return key === "End" ? count - 1 : undefined;
}

/** Moves the line under the tabs from the old one to the new one. */
function slide(from: HTMLElement, to: HTMLElement): void {
	const start = from.offsetLeft - to.offsetLeft;
	const [old = 0, now = 0] = [from, to].map((tab) => Number.parseFloat(getComputedStyle(tab, "::after").width));
	const moved = `translateX(${start}px) scaleX(${old / now || 1})`;
	to.animate([{ transform: moved }, { transform: "none" }], { pseudoElement: "::after", ...motion(to, "normal") });
}

function grow(frame: HTMLElement, from: number): void {
	for (const running of frame.getAnimations()) {
		running.cancel();
	}
	const heights = [from, frame.offsetHeight].map((height) => ({ height: `${height}px`, overflow: "clip" }));
	frame.animate(heights, motion(frame, "normal"));
}
