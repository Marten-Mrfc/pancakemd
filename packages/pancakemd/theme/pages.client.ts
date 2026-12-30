import { behavior } from "pancakemd/client";

/**
 * Opens the pages of the site without loading a new document, in browsers that can. `export default null` in
 * `components/pages.client.ts` brings back a whole load for every page. `pancakemd dev` leaves these rules out, and loads whole pages.
 */
export default behavior("html", () => {
	const rules = document.querySelector("[type=speculationrules]");
	rules && setTimeout(() => import("./page-change").then((module) => module.followLinks(rules)));
});
