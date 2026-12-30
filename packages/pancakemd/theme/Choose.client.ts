import { behavior } from "pancakemd/client";
import { choose, onChoice } from "./choice";

type Apply = (element: HTMLElement, value?: string) => void;

export default behavior("[data-pc-choose]", (group, { signal }) => {
	const key = group.dataset.pcChoose ?? "";
	const apply = (window as unknown as { pcChoose?: Apply }).pcChoose;
	apply?.(group);
	group.addEventListener(
		"change",
		(event) => {
			const top = group.getBoundingClientRect().top;
			choose(key, (event.target as HTMLInputElement).value);
			scrollBy({ top: group.getBoundingClientRect().top - top, behavior: "instant" });
		},
		{ signal },
	);
	onChoice(key, signal, (value) => apply?.(group, value));
});
