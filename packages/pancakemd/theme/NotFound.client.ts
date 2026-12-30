import { behavior } from "pancakemd/client";
import { closest, sameAs } from "./closest";

export default behavior(".pc-not-found", (root) => {
	const suggestions = root.querySelector<HTMLElement>(".pc-not-found-close");
	const pages = JSON.parse(root.querySelector("script")?.textContent ?? "[]");
	const path = decodeURIComponent(location.pathname);
	const moved = sameAs(path, pages);
	if (moved) {
		location.replace(moved + location.search + location.hash);
		return;
	}
	const found = closest(path, pages);
	if (!suggestions || found.length === 0) {
		return;
	}
	suggestions.querySelector("ul")?.replaceChildren(
		...found.map(([href, title]) => {
			const item = document.createElement("li");
			const link = item.appendChild(document.createElement("a"));
			link.href = href;
			const name = link.appendChild(document.createElement("strong"));
			name.textContent = title;
			link.append(" ", address(href));
			return item;
		}),
	);
	suggestions.hidden = false;
});

/** Readers compare it with what they typed. */
function address(href: string): HTMLElement {
	const text = document.createElement("span");
	text.textContent = decodeURIComponent(href);
	return text;
}
