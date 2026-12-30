/**
 * Coming from another page of the site, keeps that page on screen until the text of this one has arrived.
 * Otherwise the browser goes from a whole page to a header with nothing under it, and everything moves once the rest is there.
 * Runs inside the page, in the head. After a second the page is shown as far as it is.
 */
export function waitForPage(): void {
	if (!(window as { navigation?: { activation?: { from?: unknown } } }).navigation?.activation?.from) {
		return;
	}
	const link = document.createElement("link");
	link.rel = "expect";
	link.setAttribute("href", "#pc-end");
	link.setAttribute("blocking", "render");
	document.head.append(link);
	setTimeout(() => link.remove(), 1000);
}
