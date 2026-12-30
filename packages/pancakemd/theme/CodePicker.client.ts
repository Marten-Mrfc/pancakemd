import { behavior } from "pancakemd/client";
import { choose, onChoice } from "./choice";

/** A code group with a list of languages instead of tabs. It shares its choice with tabs that have the same key. */
export default behavior(".pc-picker", (group, { signal }) => {
	const list = group.querySelector<HTMLSelectElement>(".pc-picker-list");
	const panels = [...group.querySelectorAll<HTMLElement>(":scope > .pc-panels > .pc-tab")];
	const key = group.dataset.pcPicker ?? "";
	if (!list) {
		return;
	}
	const show = (index: number) => {
		if (index < 0) {
			return;
		}
		list.selectedIndex = index;
		panels.forEach((panel, i) => {
			if (i === index) {
				panel.removeAttribute("hidden");
			} else {
				panel.setAttribute("hidden", "until-found");
			}
		});
	};
	list.addEventListener(
		"change",
		() => {
			show(list.selectedIndex);
			if (key) {
				choose(key, list.value);
			}
		},
		{ signal },
	);
	panels.forEach((panel, i) => panel.addEventListener("beforematch", () => show(i), { signal }));
	if (key) {
		onChoice(key, signal, (value) => show([...list.options].findIndex((option) => option.value === value)));
	}
	(window as unknown as { pcPicker?: (group: HTMLElement) => void }).pcPicker?.(group);
});
