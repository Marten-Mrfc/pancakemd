import { behavior } from "pancakemd/client";
import { restoreSidebar } from "./sidebar-state";

/** Where each link is on the screen, for a list that has other links around it on the next page. */
function placesOf(nav: HTMLElement): Record<string, number> | undefined {
	if (!nav.querySelector("a[data-pc-more]")) {
		return undefined;
	}
	const { top, height } = nav.getBoundingClientRect();
	const links = Array.from(nav.querySelectorAll("a"), (link) => [link.getAttribute("href"), Math.round(link.getBoundingClientRect().top - top)] as const);
	return Object.fromEntries(links.filter(([, at]) => at > 0 && at < height));
}

export default behavior(".pc-sidebar", (nav, { signal }) => {
	const save = () => {
		const open: Record<string, boolean> = {};
		const parts: Record<string, string> = {};
		for (const group of nav.querySelectorAll("details")) {
			const key = group.dataset.pcGroup ?? "";
			open[key] = group.open;
			if (group.open && group.dataset.pcPart === "filled") {
				parts[key] = group.lastElementChild?.outerHTML ?? "";
			}
		}
		try {
			const state = { open, top: nav.scrollTop, places: placesOf(nav), rest: nav.querySelector<HTMLElement>("[data-pc-rest]")?.dataset.pcRest, parts };
			sessionStorage.setItem(`pc-sidebar:${nav.dataset.pcCategory}`, JSON.stringify(state));
		} catch {}
	};
	document.addEventListener("prerenderingchange", restoreSidebar, { signal });
	// At `pagehide` the old page has just been marked for a new layout, which asking for a place would make the reader wait for.
	addEventListener("onpageswap" in window ? "pageswap" : "pagehide", save, { signal });
	document.addEventListener("pancakemd:leave", save, { signal });
	nav.addEventListener("click", (event) => (event.target as Element).closest("summary") && setTimeout(save), { signal });
	document.addEventListener("pancakemd:update", restoreSidebar, { signal });
});
