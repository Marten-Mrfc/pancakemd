import { behavior, t } from "pancakemd/client";

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

/** Lets the reader tick off steps. The ticks are kept on their machine, per page. */
export default behavior('[data-pc-steps="checkable"]', (steps, { signal }) => {
	const list = steps.querySelector<HTMLOListElement>(":scope > ol");
	if (!list) {
		return;
	}
	const key = `pc-steps:${location.pathname}#${steps.id}`;
	const items = [...list.children] as HTMLElement[];
	const done = new Set(load(key));
	items.forEach((item, i) => {
		const number = i + list.start;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "pc-step-check";
		button.setAttribute("aria-label", t("step.done", { number }));
		button.innerHTML = `<span>${number}</span>${TICK}`;
		const paint = () => {
			button.setAttribute("aria-pressed", String(done.has(i)));
			item.toggleAttribute("data-done", done.has(i));
		};
		button.addEventListener(
			"click",
			() => {
				done.has(i) ? done.delete(i) : done.add(i);
				save(key, [...done]);
				paint();
			},
			{ signal },
		);
		paint();
		item.append(button);
	});
});

function load(key: string): number[] {
	try {
		return JSON.parse(localStorage.getItem(key) ?? "[]") as number[];
	} catch {
		return [];
	}
}

function save(key: string, done: number[]): void {
	try {
		done.length > 0 ? localStorage.setItem(key, JSON.stringify(done)) : localStorage.removeItem(key);
	} catch {
		return;
	}
}
