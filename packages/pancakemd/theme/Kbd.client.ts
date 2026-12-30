import { behavior } from "pancakemd/client";

const MODIFIERS = ["control", "alt", "shift", "meta"] as const;
const AT_LEAST = 350;

/** Lights up a combination on the page while the reader presses it. */
export default behavior("html", (_root, { signal }) => {
	document.addEventListener(
		"keydown",
		(event) => {
			if (event.repeat || isTyping(event.target)) {
				return;
			}
			const names = pressed(event);
			for (const combination of document.querySelectorAll<HTMLElement>("[data-pc-keys]")) {
				const wanted = (combination.dataset.pcKeys ?? "").split(" ");
				if (wanted.length === names.size && wanted.every((name) => names.has(name))) {
					light(combination);
				}
			}
		},
		{ signal, capture: true },
	);

	function light(combination: HTMLElement): void {
		const since = performance.now();
		combination.dataset.pressed = "";
		const release = () => setTimeout(() => delete combination.dataset.pressed, Math.max(0, AT_LEAST - performance.now() + since));
		document.addEventListener("keyup", release, { once: true, signal });
		addEventListener("blur", release, { once: true, signal });
	}
});

function pressed(event: KeyboardEvent): Set<string> {
	const held = { control: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey };
	const names = new Set<string>(MODIFIERS.filter((name) => held[name]));
	const letter = /^Key([A-Z])$|^Digit(\d)$/.exec(event.code);
	const key = letter ? (letter[1] ?? letter[2] ?? "") : event.key === " " ? "space" : event.key;
	const symbol = !letter && key.length === 1 && /[^\w\s]/.test(key);
	if (symbol) {
		names.delete("shift");
	}
	return names.add(key.toLowerCase());
}

function isTyping(target: EventTarget | null): boolean {
	return target instanceof HTMLElement && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.localName));
}
