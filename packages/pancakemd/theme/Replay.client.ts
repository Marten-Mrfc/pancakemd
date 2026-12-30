import { behavior, t } from "pancakemd/client";
import { onceVisible, remember } from "./client-tools";
import { replayTimes } from "./replay-times";

const seen = remember<boolean>();
const SEEK_KEY = 500;

/** Uses .pc-replay with an id, .pc-line with data-prompt or data-out, a .pc-replay-play button and a .pc-replay-seek range. */
export default behavior(".pc-replay", (root, { signal, reducedMotion }) => {
	const lines = [...root.querySelectorAll<HTMLElement>(".pc-line")];
	const play = root.querySelector<HTMLButtonElement>(".pc-replay-play");
	const seek = root.querySelector<HTMLInputElement>(".pc-replay-seek");
	if (!play || !seek) {
		return;
	}
	const texts = lines.map((line) => line.textContent?.replace(/\n$/, "") ?? "");
	const prompts = lines.map((line) => (line.dataset.prompt ? line.dataset.prompt.length + 1 : 0));
	const typed = lines.map((line, i) => (line.dataset.out === undefined ? (texts[i]?.length ?? 0) : 0));
	const { times, length } = replayTimes(lines.map((_, i) => ({ typed: typed[i] ?? 0, text: texts[i] ?? "" })));
	const speed = Number(root.dataset.speed) || 1;
	let clock = length;
	let last = 0;
	let frame = 0;

	const draw = () => {
		const isDone = clock >= length;
		for (const [i, line] of lines.entries()) {
			const { from, typeFrom, typeTo } = times[i] ?? { from: 0, typeFrom: 0, typeTo: 0 };
			line.toggleAttribute("data-later", !isDone && clock < from);
			const isTyping = !isDone && clock >= from && clock < typeTo;
			line.toggleAttribute("data-typing", isTyping);
			if (isTyping) {
				const share = Math.max(0, (clock - typeFrom) / (typeTo - typeFrom));
				line.style.setProperty("--typed", String((prompts[i] ?? 0) + Math.floor(share * (typed[i] ?? 0))));
			}
		}
		seek.value = String(clock / length);
		seek.style.setProperty("--at", `${(clock / length) * 100}%`);
		seek.setAttribute("aria-valuetext", `${Math.round((clock / length) * 100)}%`);
	};

	const stop = () => {
		cancelAnimationFrame(frame);
		frame = 0;
		root.removeAttribute("data-playing");
		play.setAttribute("aria-label", t("video.play"));
	};
	const tick = (now: number) => {
		clock = Math.min(length, clock + (now - last) * speed);
		last = now;
		draw();
		if (clock >= length) {
			stop();
			return;
		}
		frame = requestAnimationFrame(tick);
	};
	const start = () => {
		seen.set(root, true);
		if (clock >= length) {
			clock = 0;
		}
		root.setAttribute("data-playing", "");
		play.setAttribute("aria-label", t("video.pause"));
		last = performance.now();
		frame = requestAnimationFrame(tick);
	};

	play.addEventListener("click", () => (frame ? stop() : start()), { signal });
	const moveTo = (time: number) => {
		stop();
		seen.set(root, true);
		clock = Math.min(length, Math.max(0, time));
		draw();
	};
	seek.addEventListener("input", () => moveTo(seek.valueAsNumber * length), { signal });
	seek.addEventListener(
		"keydown",
		(event) => {
			const step = { ArrowLeft: -SEEK_KEY, ArrowDown: -SEEK_KEY, ArrowRight: SEEK_KEY, ArrowUp: SEEK_KEY }[event.key];
			if (step) {
				event.preventDefault();
				moveTo(clock + step);
			}
		},
		{ signal },
	);

	if (!reducedMotion() && !seen.get(root) && root.dataset.waits === undefined) {
		clock = 0;
		onceVisible(root, signal, () => frame === 0 && !seen.get(root) && start(), 0.5);
	}
	draw();
	return stop;
});
