import { behavior } from "pancakemd/client";

export default behavior(".pc-announcement", (bar, { signal }) => {
	const close = () => {
		try {
			localStorage.setItem("pc-announcement", bar.querySelector("p")?.textContent ?? "");
		} catch {}
		bar.hidden = true;
		// The button is gone, so the keyboard goes on from the start of the page.
		document.querySelector<HTMLElement>(".pc-header a")?.focus();
	};
	bar.querySelector(".pc-announcement-close")?.addEventListener("click", close, { signal });
});
