import { behavior, t } from "pancakemd/client";

/** Uses .pc-glossary with an input, .pc-glossary-group sections and .pc-glossary-entry[data-words]. */
export default behavior(".pc-glossary", (root, { signal }) => {
	const input = root.querySelector("input");
	const count = root.querySelector(".pc-glossary-count");
	const groups = [...root.querySelectorAll<HTMLElement>(".pc-glossary-group")].map((group) => ({
		group,
		link: root.querySelector(`a[href="#${group.id}"]`),
		entries: [...group.querySelectorAll<HTMLElement>(".pc-glossary-entry")],
	}));
	if (!input) {
		return;
	}
	const filter = () => {
		const wanted = input.value.toLowerCase().split(/\s+/).filter(Boolean);
		let shown = 0;
		for (const { group, link, entries } of groups) {
			for (const entry of entries) {
				entry.hidden = !wanted.every((word) => entry.dataset.words?.includes(word));
				shown += Number(!entry.hidden);
			}
			group.hidden = entries.every((entry) => entry.hidden);
			link?.toggleAttribute("data-empty", group.hidden);
			link?.setAttribute("tabindex", group.hidden ? "-1" : "0");
			link?.setAttribute("aria-disabled", String(group.hidden));
		}
		if (count) {
			const found = shown === 0 ? t("glossary.none", { text: input.value.trim() }) : t("glossary.count", { count: shown });
			count.textContent = wanted.length === 0 ? "" : found;
		}
	};
	input.addEventListener("input", filter, { signal });
	input.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape" && input.value) {
				event.preventDefault();
				input.value = "";
				filter();
			}
		},
		{ signal },
	);
	filter();
});
