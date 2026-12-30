import { behavior } from "pancakemd/client";
import { onChoice } from "./choice";

type Apply = (element: HTMLElement, value?: string) => void;

/** Follows the choice made in tabs or a ::choose with the same key. */
export default behavior("[data-pc-only]", (block, { signal }) => {
	const apply = (window as unknown as { pcOnly?: Apply }).pcOnly;
	apply?.(block);
	onChoice(block.dataset.pcOnly ?? "", signal, (value) => apply?.(block, value));
});
