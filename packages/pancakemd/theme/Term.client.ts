import { behavior } from "pancakemd/client";
import { close, isInCard, isOpen, later, leave, show } from "./hover-card";

const OPEN_MS = 220;

/** Uses a.pc-term[data-term] and the popover #tip-<term> that the first use of the term brings along. */
export default behavior(".pc-term", (term, { signal }) => {
	let isTouch = false;
	const explain = (y?: number) => {
		const card = document.getElementById(`tip-${term.dataset.term}`);
		card && show(term, card, y);
	};
	term.addEventListener(
		"pointerenter",
		(event) => {
			if (event.pointerType === "mouse") {
				later(() => explain(event.clientY), isOpen() ? 0 : OPEN_MS);
			}
		},
		{ signal },
	);
	term.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && leave(), { signal });
	term.addEventListener("focus", () => term.matches(":focus-visible") && !isTouch && explain(), { signal });
	term.addEventListener("blur", (event) => isInCard(event.relatedTarget) || later(close, 0), { signal });
	term.addEventListener("pointerdown", (event) => (isTouch = event.pointerType === "touch"), { signal });
	term.addEventListener(
		"click",
		(event) => {
			if (isTouch && !isOpen(term)) {
				event.preventDefault();
				explain(event.clientY);
			}
		},
		{ signal },
	);
	return () => isOpen(term) && close();
});
