import { behavior } from "pancakemd/client";
import { announce } from "./clipboard";
import { remember } from "./client-tools";

const places = remember<number>();

/** Uses .pc-tour with an id, lines in .pc-line, and .pc-tour-stop[data-from][data-to] between a back and a next button. */
export default behavior(".pc-tour", (root, { signal, reducedMotion }) => {
	const lines = [...root.querySelectorAll<HTMLElement>(".pc-tour-code .pc-line")];
	const stops = [...root.querySelectorAll<HTMLElement>(".pc-tour-stop")];
	const back = root.querySelector<HTMLButtonElement>(".pc-tour-back");
	const next = root.querySelector<HTMLButtonElement>(".pc-tour-next");
	const pre = lines[0]?.closest<HTMLElement>("pre");
	let current = 0;

	const rangeOf = (stop: HTMLElement | undefined) => ({ from: Number(stop?.dataset.from), to: Number(stop?.dataset.to) });

	const show = (index: number, isSmooth: boolean) => {
		current = Math.min(stops.length - 1, Math.max(0, index));
		places.set(root, current);
		const { from, to } = rangeOf(stops[current]);
		for (const [i, line] of lines.entries()) {
			line.toggleAttribute("data-tour", i + 1 >= from && i + 1 <= to);
		}
		root.toggleAttribute("data-aimed", from > 0);
		for (const [i, stop] of stops.entries()) {
			stop.toggleAttribute("data-current", i === current);
		}
		back?.toggleAttribute("disabled", current === 0);
		next?.toggleAttribute("disabled", current === stops.length - 1);
		const [first, last] = [lines[from - 1], lines[Math.min(to, lines.length) - 1]];
		if (!pre || !first || !last) {
			return;
		}
		const box = pre.getBoundingClientRect();
		const middle = (first.getBoundingClientRect().top + last.getBoundingClientRect().bottom) / 2;
		pre.scrollBy({ top: middle - box.top - box.height / 2, behavior: isSmooth && !reducedMotion() ? "smooth" : "instant" });
	};

	const go = (index: number) => {
		const isMove = index !== current && index >= 0 && index < stops.length;
		if (!isMove) {
			return;
		}
		const had = document.activeElement;
		show(index, true);
		const other = had === back ? next : had === next ? back : undefined;
		if (had instanceof HTMLButtonElement && had.disabled) {
			other?.focus();
		}
		const stop = stops[current];
		const texts = [...(stop?.children ?? [])].map((part) => part.textContent?.trim());
		announce([stop?.dataset.step, ...texts].join(". "));
	};

	back?.addEventListener("click", () => go(current - 1), { signal });
	next?.addEventListener("click", () => go(current + 1), { signal });
	root.querySelector(".pc-tour-bar")?.addEventListener(
		"keydown",
		(event) => {
			const step = { ArrowLeft: -1, ArrowRight: 1 }[(event as KeyboardEvent).key];
			if (step) {
				event.preventDefault();
				go(current + step);
			}
		},
		{ signal },
	);
	for (const [i, line] of lines.entries()) {
		line.addEventListener(
			"click",
			() => {
				const { from, to } = rangeOf(stops[current]);
				const isHere = i + 1 >= from && i + 1 <= to;
				if (!isHere && getSelection()?.isCollapsed) {
					go(stops.findIndex((stop) => i + 1 >= rangeOf(stop).from && i + 1 <= rangeOf(stop).to));
				}
			},
			{ signal },
		);
	}
	show(places.get(root) ?? 0, false);
});
