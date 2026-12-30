import { behavior, t } from "pancakemd/client";
import { announce } from "./clipboard";
import { glide } from "./glide";

/** Shows only the changelog entries with the chosen tag. */
export default behavior("[data-pc-update-filter]", (filter, { signal, reducedMotion }) => {
	const buttons = [...filter.querySelectorAll<HTMLButtonElement>("button")];
	addEventListener(
		"hashchange",
		() => {
			const entry = document.getElementById(decodeURIComponent(location.hash.slice(1)))?.closest<HTMLElement>(".pc-update");
			if (entry?.hidden) {
				buttons[0]?.click();
				entry.scrollIntoView();
			}
		},
		{ signal },
	);
	filter.addEventListener(
		"click",
		(event) => {
			const chosen = event.target instanceof Element ? event.target.closest("button") : null;
			if (!chosen) {
				return;
			}
			const tag = chosen.dataset.tag ?? "";
			const entries = [...document.querySelectorAll<HTMLElement>(".pc-update")];
			for (const button of buttons) {
				button.setAttribute("aria-pressed", String(button === chosen));
			}
			glide(entries, reducedMotion(), () => {
				for (const entry of entries) {
					entry.hidden = tag !== "" && !(entry.dataset.tags ?? "").split(" ").includes(tag);
				}
			});
			announce(t("update.count", { number: entries.filter((entry) => !entry.hidden).length, total: entries.length }));
		},
		{ signal },
	);
});
