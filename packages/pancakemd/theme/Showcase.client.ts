import { behavior } from "pancakemd/client";

/** The same width as in Showcase.css. */
const WIDE = 704;

export default behavior("[data-pc-showcase]", (root, { signal }) => {
	const parts = [...root.querySelectorAll<HTMLElement>(".pc-showcase-part")];
	const show = (part: HTMLElement | undefined) => {
		if (!part || "active" in part.dataset) {
			return;
		}
		for (const other of parts) {
			other.toggleAttribute("data-active", other === part);
			const link = other.querySelector(".pc-anchor");
			link?.setAttribute("aria-current", String(other === part));
		}
	};
	const wide = () => root.clientWidth >= WIDE;
	const partOf = (event: Event) =>
		wide() ? ((event.target as Element).closest(".pc-showcase-text")?.parentElement ?? undefined) : undefined;

	parts.find((part) => "active" in part.dataset)?.querySelector(".pc-anchor")?.setAttribute("aria-current", "true");

	if (root.dataset.pcShowcase === "scroll") {
		const observer = new IntersectionObserver(
			(entries) => {
				const entered = entries.find((entry) => entry.isIntersecting);
				show(entered?.target.parentElement ?? undefined);
			},
			{ rootMargin: "-45% 0px -50%" },
		);
		for (const text of root.querySelectorAll(".pc-showcase-text")) {
			observer.observe(text);
		}
		signal.addEventListener("abort", () => observer.disconnect());
		return;
	}
	root.addEventListener(
		"click",
		(event) => {
			const part = partOf(event);
			const link = (event.target as Element).closest("a");
			if (!part || (link && !link.matches(".pc-anchor"))) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			show(part);
		},
		{ signal },
	);
	root.addEventListener("focusin", (event) => (event.target as Element).matches(".pc-anchor") && show(partOf(event)), { signal });
});
