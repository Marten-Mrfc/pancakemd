import { behavior } from "pancakemd/client";
import { motion, remember } from "./client-tools";

const places = remember<string>();

/** Uses .pc-flow with an id, .pc-flow-state with ids and [data-current], and links with the id of a state. */
export default behavior(".pc-flow", (root, { signal }) => {
	const states = new Map([...root.querySelectorAll<HTMLElement>(".pc-flow-state")].map((state) => [state.id, state]));
	const stops = [...root.querySelectorAll<HTMLAnchorElement>(".pc-flow-stop")];
	const restart = root.querySelector<HTMLButtonElement>(".pc-flow-restart");
	const start = root.querySelector(".pc-flow-state[data-current]")?.id ?? "";
	let current = start;

	const show = (id: string) => {
		const state = states.get(id);
		if (!state) {
			return;
		}
		current = id;
		places.set(root, id);
		const next = new Set([...state.querySelectorAll<HTMLAnchorElement>(".pc-flow-move")].map((move) => move.hash));
		for (const other of states.values()) {
			other.toggleAttribute("data-current", other === state);
		}
		for (const stop of stops) {
			stop.toggleAttribute("data-next", next.has(stop.hash));
			if (stop.hash === hashOf(id)) {
				stop.setAttribute("aria-current", "true");
			} else {
				stop.removeAttribute("aria-current");
			}
		}
		restart?.toggleAttribute("hidden", id === start);
	};

	const go = (id: string) => {
		const before = states.get(current);
		show(id);
		const state = states.get(id);
		if (!state || before === state) {
			return;
		}
		state.focus({ preventScroll: true });
		for (const fact of state.querySelectorAll<HTMLElement>("[data-fact]")) {
			const old = before?.querySelector(`[data-fact="${CSS.escape(fact.dataset.fact ?? "")}"]`);
			if (old && old.textContent !== fact.textContent) {
				fact.animate([{ background: "var(--pc-accent-soft)", boxShadow: "0 0 0 0.3rem var(--pc-accent-soft)" }, {}], {
					duration: (motion(fact, "slow").duration as number) * 4,
				});
			}
		}
	};

	const readHash = () => {
		const id = decodeURIComponent(location.hash.slice(1));
		if (states.has(id)) {
			show(id);
			root.scrollIntoView({ block: "center" });
			return true;
		}
		return false;
	};

	root.addEventListener(
		"click",
		(event) => {
			const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(".pc-flow-move, .pc-flow-stop") : null;
			if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
				event.preventDefault();
				go(decodeURIComponent(link.hash.slice(1)));
			}
		},
		{ signal },
	);
	restart?.addEventListener("click", () => go(start), { signal });
	addEventListener("hashchange", readHash, { signal });
	if (!readHash()) {
		show(places.get(root) ?? start);
	}
});

function hashOf(id: string): string {
	const link = document.createElement("a");
	link.href = `#${id}`;
	return link.hash;
}
