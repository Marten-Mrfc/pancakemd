import { behavior } from "pancakemd/client";

/** Browsers open a closed block for a link that points inside it, but not all of them do yet. */
export default behavior("html", (_root, { signal }) => {
	const reveal = () => {
		const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
		const closed: HTMLDetailsElement[] = [];
		for (let at = target?.closest("details"); at; at = at.parentElement?.closest("details")) {
			if (!at.open) {
				closed.push(at);
			}
		}
		for (const details of closed) {
			details.open = true;
		}
		if (closed.length > 0) {
			target?.scrollIntoView();
		}
	};
	addEventListener("hashchange", reveal, { signal });
	document.addEventListener(
		"click",
		(event) => {
			const link = event.target instanceof Element ? event.target.closest("a") : null;
			if (link?.hash && link.hash === location.hash && link.pathname === location.pathname) {
				reveal();
			}
		},
		{ signal },
	);
	reveal();
});
