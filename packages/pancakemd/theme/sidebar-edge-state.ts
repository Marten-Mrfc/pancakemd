/** In pixels. */
export const SIDEBAR_WIDTHS = { min: 200, max: 480 };

/** Gives the side columns the width the reader chose, and keeps them hidden while the reader wants that. Runs before the first paint. */
export function applySidebarEdge(): void {
	const root = document.documentElement;
	try {
		const width = Number(localStorage.getItem("pc-sidebar-width"));
		if (width) {
			root.style.setProperty("--pc-sidebar-width", `${width}px`);
		} else {
			root.style.removeProperty("--pc-sidebar-width");
		}
		root.toggleAttribute("data-pc-focus", sessionStorage.getItem("pc-focus") === "1");
	} catch {}
}
