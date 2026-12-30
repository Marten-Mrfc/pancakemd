import { behavior } from "pancakemd/client";

/** The button in the header does the work: it loads the box, and gets the focus back when the box closes. */
export default behavior<HTMLButtonElement>(".pc-search-field", (field, { signal }) => {
	const opener = document.querySelector<HTMLElement>(".pc-search-open");
	field.addEventListener("click", () => opener?.click(), { signal });
	for (const event of ["pointerenter", "focus"]) {
		field.addEventListener(event, () => opener?.dispatchEvent(new Event(event)), { signal });
	}
});
