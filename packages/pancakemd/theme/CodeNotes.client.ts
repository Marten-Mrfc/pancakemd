import { behavior, t } from "pancakemd/client";

/** Connects a number in the code with the list below it. Pointing at one side lights up the other. */
export default behavior(".pc-note", (marker, { signal, reducedMotion }) => {
	const block = marker.closest(".pc-code-group") ?? marker.closest(".pc-code");
	const list = block?.nextElementSibling;
	const number = marker.dataset.note ?? "";
	const item = list instanceof HTMLOListElement ? list.children[Number(number) - list.start] : undefined;
	if (!(item instanceof HTMLElement)) {
		return;
	}
	const light = (on: boolean) => {
		for (const part of [marker, marker.closest(".pc-line"), item]) {
			part?.toggleAttribute("data-noted", on);
		}
	};
	for (const part of [marker, item]) {
		for (const event of ["pointerenter", "focus"]) {
			part.addEventListener(event, () => light(true), { signal });
		}
		for (const event of ["pointerleave", "blur"]) {
			part.addEventListener(event, () => light(false), { signal });
		}
	}
	const open = () => {
		item.tabIndex = -1;
		item.focus({ preventScroll: true });
		item.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "instant" : "smooth" });
	};
	marker.tabIndex = 0;
	marker.setAttribute("role", "button");
	marker.setAttribute("aria-label", t("code.note", { number }));
	marker.addEventListener("click", open, { signal });
	marker.addEventListener(
		"keydown",
		(event) => {
			if (event.key !== "Enter" && event.key !== " ") {
				return;
			}
			event.preventDefault();
			open();
		},
		{ signal },
	);
});
