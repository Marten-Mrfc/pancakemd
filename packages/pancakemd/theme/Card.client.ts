import { behavior } from "pancakemd/client";

/** The title link covers the card. Its text lies on top, so it can be selected; a plain click there follows the link too. */
export default behavior("[data-pc-card]", (card, { signal }) => {
	const link = card.querySelector<HTMLAnchorElement>(".pc-card-title a");
	card.addEventListener(
		"click",
		(event) => {
			const inside = event.target instanceof Element && event.target.closest("a, button, input, summary");
			if (!link || inside || getSelection()?.toString()) {
				return;
			}
			link.dispatchEvent(new MouseEvent("click", { ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, bubbles: false, cancelable: true }));
		},
		{ signal },
	);
});
