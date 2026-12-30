/**
 * Puts the sidebar back as the reader left it: open groups and scroll position, kept per category.
 * A closed group of a large sidebar gets back what `LargeSidebar.client.ts` loaded into it. Runs inside the page before the first paint, and again after a live edit or when a prepared page is shown.
 */
export function restoreSidebar(): void {
	const nav = document.getElementById("pc-sidebar");
	if (!nav) {
		return;
	}
	let saved: { open?: Record<string, boolean>; top?: number; places?: Record<string, number>; rest?: string; parts?: Record<string, string> } = {};
	try {
		saved = JSON.parse(sessionStorage.getItem(`pc-sidebar:${nav.dataset.pcCategory}`) ?? "{}");
	} catch {}
	const parts = (saved.rest === nav.querySelector<HTMLElement>("[data-pc-rest]")?.dataset.pcRest && saved.parts) || {};
	const current = nav.querySelector<HTMLElement>("[aria-current]");
	for (const group of nav.querySelectorAll("details")) {
		const key = group.dataset.pcGroup ?? "";
		const open = saved.open?.[key];
		const part = parts[key];
		if (part && group.dataset.pcPart === "") {
			group.dataset.pcPart = "filled";
			group.lastElementChild?.remove();
			group.insertAdjacentHTML("beforeend", part);
		}
		if (open !== undefined && !group.parentElement?.contains(current)) {
			group.open = open;
		}
	}
	// Asking for a place makes the browser lay out the page an extra time. A phone hides the sidebar, and on a first visit Sidebar.css scrolls to the current page.
	if (saved.top === undefined || matchMedia("(max-width: 56rem)").matches) {
		return;
	}
	// In the frame that is painted next: while the page loads its text has arrived by then, so one layout does for both.
	requestAnimationFrame(() => {
		nav.scrollTop = saved.top ?? 0;
		if (!current) {
			return;
		}
		const box = nav.getBoundingClientRect();
		const { top, bottom } = current.getBoundingClientRect();
		const place = saved.places?.[current.getAttribute("href") ?? ""];
		if (place !== undefined) {
			nav.scrollTop += top - box.top - place;
			return;
		}
		if (top < box.top + 24 || bottom > box.bottom - 24) {
			nav.scrollTop += top - box.top - box.height / 3;
		}
	});
}
