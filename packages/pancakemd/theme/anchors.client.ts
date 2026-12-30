import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";

/** Few addresses miss their heading, so the search for one that looks like it is not on every page. */
function follow() {
	const id = decodeURIComponent(location.hash.slice(1));
	if (id && !document.getElementById(id)) {
		void import("./anchor-match").then((module) => module.goToMatch(id));
	}
}

/** A heading is a link to itself. Following it also puts the full address on the clipboard. */
export default behavior(".pc-main", (main, { signal }) => {
	main.addEventListener(
		"click",
		(event) => {
			const link = (event.target as Element).closest<HTMLAnchorElement>(".pc-anchor");
			if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
				void copy(link.href, link);
			}
		},
		{ signal },
	);
	addEventListener("hashchange", follow, { signal });
	follow();
});
