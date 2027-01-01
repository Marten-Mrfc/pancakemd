import { behavior, loadStyles } from "pancakemd/client";

/**
 * Tells readers who come back what changed since they read the page. What they read stays in their own browser.
 * To leave this out, make `components/PageMeta.client.ts` with `export default null`.
 */
export default behavior("[data-pc-seen]", (time, { signal }) => {
	const look = () => void import("./seen-changes").then(({ compareVisit }) => compareVisit(Date.parse(time.getAttribute("datetime") ?? ""), () => loadStyles("SeenBox"), signal)).catch(() => {});
	const wait = () => (window.requestIdleCallback ?? setTimeout)(look);
	// A page that the browser made in advance is not read yet.
	if ((document as { prerendering?: boolean }).prerendering) {
		document.addEventListener("prerenderingchange", wait, { once: true, signal });
		return;
	}
	wait();
});
