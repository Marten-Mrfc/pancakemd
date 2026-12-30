import { behavior } from "pancakemd/client";

const SKIP = "[popover], [data-peek='false'], .pc-cards, h1, h2, h3, h4, h5, h6";
const PAGE = /(?:\/|\.html|\/[^./]+)$/;

/** Only loaded by readers who hover over a link, or reach one with the keyboard. */
let card: typeof import("./peek-card") | undefined;

/** Links in the text show the start of what they lead to. Put data-peek="false" around a link to stop that. */
export default behavior<HTMLAnchorElement>(".pc-content a[href]:not([class])", (link, { signal }) => {
	if (link.origin !== location.origin || !PAGE.test(link.pathname) || link.closest(SKIP)) {
		return;
	}
	/** The state is only checked after a wait: Firefox applies :hover after pointerenter, so at once it would never match. */
	const enter = async (state: string, y?: number) => {
		if (!card) {
			card = await import("./peek-card");
			if (!link.matches(state)) {
				return;
			}
		}
		card.enter(link, y);
	};
	const leave = () => card?.leave();
	link.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && enter(":hover", event.clientY), { signal });
	link.addEventListener("focus", () => link.matches(":focus-visible") && enter(":focus"), { signal });
	link.addEventListener("pointerleave", leave, { signal });
	link.addEventListener("blur", leave, { signal });
});
