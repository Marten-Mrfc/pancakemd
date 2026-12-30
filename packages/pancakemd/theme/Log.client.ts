import { behavior, t } from "pancakemd/client";
import { announce } from "./clipboard";
import { glide } from "./glide";

export default behavior(".pc-log", (log, { signal, reducedMotion }) => {
	const pre = log.querySelector<HTMLElement>(".pc-pre");
	const filters = [...log.querySelectorAll<HTMLButtonElement>(".pc-log-filter")];
	const jump = log.querySelector<HTMLButtonElement>(".pc-log-jump");
	if (!pre) {
		return;
	}
	const lines = [...pre.querySelectorAll<HTMLElement>(":scope > code > *")];
	const toggle = (filter: HTMLButtonElement | undefined) => {
		filter?.setAttribute("aria-pressed", String(filter.getAttribute("aria-pressed") !== "true"));
		const shown = filters.filter((other) => other.getAttribute("aria-pressed") === "true");
		if (shown.length === 0) {
			delete log.dataset.only;
			return;
		}
		log.dataset.only = shown.map((other) => other.dataset.level).join(" ");
	};
	const entries = [...pre.querySelectorAll<HTMLElement>(".pc-line[data-entry]")];
	const count = () => {
		const only = log.dataset.only?.split(" ");
		const number = entries.filter((entry) => !only || only.includes(entry.dataset.level ?? "")).length;
		announce(t("update.count", { number, total: entries.length }));
	};
	for (const filter of filters) {
		filter.addEventListener(
			"click",
			() => {
				glide(lines, reducedMotion(), () => toggle(filter), "var(--pc-code-sheet)");
				count();
			},
			{ signal },
		);
	}
	const errors = [...pre.querySelectorAll<HTMLElement>('.pc-line[data-entry][data-level="error"]')];
	let next = 0;
	jump?.addEventListener(
		"click",
		() => {
			const line = errors[next];
			if (!line) {
				return;
			}
			next = (next + 1) % errors.length;
			const only = log.dataset.only;
			if (only && !only.includes("error")) {
				toggle(filters.find((filter) => filter.dataset.level === "error"));
			}
			announce(line.textContent.trim());
			const fromTop = line.getBoundingClientRect().top - pre.getBoundingClientRect().top;
			pre.scrollBy({ top: fromTop - pre.clientHeight / 3, behavior: reducedMotion() ? "instant" : "smooth" });
			line.scrollIntoView({ block: "nearest", inline: "nearest" });
			line.removeAttribute("data-found");
			requestAnimationFrame(() => line.setAttribute("data-found", ""));
			line.addEventListener("animationend", () => line.removeAttribute("data-found"), { once: true, signal });
		},
		{ signal },
	);
});
