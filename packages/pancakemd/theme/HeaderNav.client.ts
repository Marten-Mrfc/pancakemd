import { behavior } from "pancakemd/client";

/** Buttons at the ends of a row of sections that does not fit, for a mouse. A finger pushes the row, and the Tab key moves it. */
export default behavior(".pc-categories", (nav, { signal, reducedMotion }) => {
	const row = nav.querySelector("ul");
	if (!row || nav.closest(".pc-menu")) {
		return;
	}
	for (const step of [-1, 1]) {
		const button = document.createElement("button");
		button.type = "button";
		button.tabIndex = -1;
		button.ariaHidden = "true";
		button.className = `pc-categories-${step < 0 ? "back" : "on"}`;
		button.addEventListener(
			"click",
			() => {
				const direction = getComputedStyle(row).direction === "rtl" ? -step : step;
				row.scrollBy({ left: direction * row.clientWidth * 0.7, behavior: reducedMotion() ? "instant" : "smooth" });
			},
			{ signal },
		);
		nav.append(button);
	}
});
