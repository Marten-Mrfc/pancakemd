import { behavior, t } from "pancakemd/client";
import { announce } from "./clipboard";

/** Keeps the ticks of a checklist on the reader's machine, per page. */
export default behavior(".pc-checklist", (list, { signal }) => {
	const boxes = [...list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
	const count = list.querySelector<HTMLElement>("[data-done]");
	const reset = list.querySelector<HTMLButtonElement>("[data-reset]");
	const key = `pc-checklist:${location.pathname}#${list.id}`;

	const paint = () => {
		const done = boxes.filter((box) => box.checked).length;
		list.style.setProperty("--done", String(done / boxes.length));
		if (count) {
			count.textContent = t("checklist.count", { number: done, total: boxes.length });
		}
		if (reset) {
			reset.hidden = done === 0;
		}
		list.toggleAttribute("data-complete", done === boxes.length);
	};
	/** Ticks that were kept are no news, so only a change is spoken. */
	const tell = () => announce(count?.textContent ?? "");
	const save = () => {
		try {
			localStorage.setItem(key, boxes.map((box) => (box.checked ? "1" : "0")).join(""));
		} catch {
			return;
		}
	};

	const stored = read(key);
	if (stored?.length === boxes.length) {
		boxes.forEach((box, i) => {
			box.checked = stored[i] === "1";
		});
	}
	paint();
	list.addEventListener(
		"change",
		() => {
			save();
			paint();
			tell();
		},
		{ signal },
	);
	reset?.addEventListener(
		"click",
		() => {
			for (const box of boxes) {
				box.checked = false;
			}
			save();
			paint();
			tell();
			boxes[0]?.focus();
		},
		{ signal },
	);
});

function read(key: string): string | undefined {
	try {
		return localStorage.getItem(key) ?? undefined;
	} catch {
		return undefined;
	}
}
