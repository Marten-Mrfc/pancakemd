/** Sent to the page as text. Lays out the parts below the first screen one by one when the browser has time, so the page answers at once. */
export function unfold(sections: HTMLElement): void {
	const parts = [...sections.children] as HTMLElement[];
	const next = () => {
		const part = parts.shift();
		if (!part) {
			sections.removeAttribute("data-folded");
			return;
		}
		part.style.contentVisibility = "visible";
		requestIdleCallback(next, { timeout: 500 });
	};
	const begin = () => requestIdleCallback(next, { timeout: 500 });
	if (document.readyState === "complete") {
		begin();
	} else {
		addEventListener("load", begin);
	}
}
