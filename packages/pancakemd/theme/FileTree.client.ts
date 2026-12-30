import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";

/** A click on a file copies its path. Tab stops once at the tree, the arrow keys move inside it. */
export default behavior(".pc-files", (tree, { signal }) => {
	const all = [...tree.querySelectorAll<HTMLElement>("summary, .pc-file-copy, .pc-file a")];
	const visible = () => all.filter((stop) => stop.checkVisibility());
	const enter = (stop: HTMLElement) => {
		for (const other of all) {
			other.tabIndex = other === stop ? 0 : -1;
		}
	};
	const first = all[0];
	if (!first) {
		return;
	}
	enter(first);
	tree.addEventListener("focusin", (event) => all.includes(event.target as HTMLElement) && enter(event.target as HTMLElement), { signal });
	tree.addEventListener(
		"click",
		(event) => {
			const file = event.target instanceof Element ? event.target.closest<HTMLElement>(".pc-file-copy") : null;
			if (file) {
				void copy(file.dataset.copy ?? "", file);
			}
		},
		{ signal },
	);
	tree.addEventListener(
		"keydown",
		(event) => {
			const stop = document.activeElement as HTMLElement;
			const stops = visible();
			const at = stops.indexOf(stop);
			if (at < 0 || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			const folder = stop.localName === "summary" ? (stop.parentElement as HTMLDetailsElement) : undefined;
			const target = destination(event.key, stops, at, folder);
			if (target === undefined) {
				return;
			}
			event.preventDefault();
			target?.focus();
		},
		{ signal },
	);
});

/** The element to focus, null when the key only opens or closes a folder, undefined when the key means nothing here. */
function destination(key: string, stops: HTMLElement[], at: number, folder?: HTMLDetailsElement): HTMLElement | null | undefined {
	if (key === "ArrowDown") {
		return stops[at + 1] ?? null;
	}
	if (key === "ArrowUp") {
		return stops[at - 1] ?? null;
	}
	if (key === "Home") {
		return stops[0];
	}
	if (key === "End") {
		return stops.at(-1);
	}
	if (key === "ArrowRight" && folder) {
		if (folder.open) {
			return stops[at + 1] ?? null;
		}
		folder.open = true;
		return null;
	}
	if (key === "ArrowLeft") {
		if (folder?.open) {
			folder.open = false;
			return null;
		}
		const from = folder ? folder.parentElement : stops[at];
		return from?.closest("details")?.querySelector("summary") ?? null;
	}
	return undefined;
}
