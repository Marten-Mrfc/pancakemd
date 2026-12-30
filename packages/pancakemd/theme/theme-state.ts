/** Applies the theme the reader chose before anything is painted. Without a choice the page follows the system. */
export function applyTheme(): void {
	const root = document.documentElement;
	root.dataset.pcJs = "";
	try {
		const theme = localStorage.getItem("pc-theme");
		if (theme) {
			root.dataset.pcTheme = theme;
		} else {
			delete root.dataset.pcTheme;
		}
	} catch {}
}
