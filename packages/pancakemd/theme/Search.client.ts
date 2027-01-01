import { type Behavior, behavior, loadStyles, t } from "pancakemd/client";
import type { HostedSearch } from "./search-hosted";
import { KEYS, hasSlash } from "./slash-key";

export type { HostedPage, HostedSearch } from "./search-hosted";

/** Session storage key for the words to mark on the page that a result opens. */
const ARRIVED = "pc-search-words";

/** After this many milliseconds the box opens, with or without its styles. */
const PATIENCE = 3000;

/** Only opens the box. Everything else is in search-box.ts and SearchBox.css, which load when a reader is about to search. */
export default searchWith();

/**
 * The search box with results from your own service. In `components/Search.client.ts`:
 * `export default searchWith(async (text) => [{ title: "Setup", url: "/guide/setup/" }])`
 */
export function searchWith(hosted?: HostedSearch): Behavior<HTMLDialogElement> {
	return behavior<HTMLDialogElement>(".pc-search", (dialog, { signal }) => {
		const input = dialog.querySelector("input");
		const opener = document.querySelector<HTMLElement>(".pc-search-open");
		if (!input) {
			return;
		}
		let box: Promise<{ opened(): void }> | undefined;
		const load = () => {
			box ??= import("./search-box").then((module) => module.searchBox(dialog, ARRIVED, signal, t, hosted));
			return box;
		};
		let opening = false;
		const open = async (start = "") => {
			if (opening || dialog.open) {
				return;
			}
			opening = true;
			prepare();
			let typed = "";
			const keys: KeyboardEvent[] = [];
			/** Catches what is typed before the box is there, and the arrows and Enter until its script is there. */
			const keep = (event: KeyboardEvent) => {
				if (event.key.length > 1) {
					keys.push(event);
				} else if (!dialog.open && !event.ctrlKey && !event.metaKey && !event.altKey) {
					event.preventDefault();
					event.stopPropagation();
					typed += event.key;
				}
			};
			document.addEventListener("keydown", keep, true);
			await Promise.race([loadStyles("SearchBox"), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
			opening = false;
			dialog.showModal();
			input.value = typed || start || input.value;
			if (!typed) {
				input.select();
			}
			load()
				.then(
					(ready) => {
						ready.opened();
						keys.forEach((event) => dialog.open && input.dispatchEvent(new KeyboardEvent("keydown", event)));
					},
					() => {
						box = undefined;
						const status = dialog.querySelector(".pc-search-status");
						if (status) {
							status.textContent = t("search.broken");
						}
					},
				)
				.finally(() => document.removeEventListener("keydown", keep, true));
		};
		const prepare = () => {
			void loadStyles("SearchBox");
			load().catch(() => (box = undefined));
		};

		opener?.addEventListener("click", () => void open(), { signal });
		opener?.addEventListener("pointerenter", prepare, { signal });
		opener?.addEventListener("focus", prepare, { signal });
		document.addEventListener(
			"keydown",
			(event) => {
				const typing = (event.target as Element).closest?.("input, textarea, select, [contenteditable]");
				const held = event.metaKey || event.ctrlKey;
				const combined = held && event.key.toLowerCase() === "k" && !event.shiftKey;
				const slash = !held && event.key === "/" && !typing && hasSlash();
				if (event.altKey || (!combined && !slash)) {
					return;
				}
				event.preventDefault();
				if (dialog.open) {
					dialog.close();
					return;
				}
				void open(selected());
			},
			{ signal },
		);
		if (opener && !hasSlash()) {
			opener.ariaKeyShortcuts = KEYS;
		}
		const arrive = () => {
			const asked = new URLSearchParams(location.search).get("search");
			if (asked) {
				history.replaceState(history.state, "", location.pathname);
				void open(asked);
			}
			if (sessionStorage.getItem(ARRIVED)) {
				void import("./search-arrival").then((module) => module.showArrival(ARRIVED, signal));
			}
		};
		// A page that the browser prepared runs this before the reader chooses it.
		if ((document as { prerendering?: boolean }).prerendering) {
			document.addEventListener("prerenderingchange", arrive, { once: true, signal });
		} else {
			arrive();
		}
	});
}

/** Text the reader selected on the page, when it is short enough to search for. */
function selected(): string {
	return /^.{1,60}$/.exec(String(getSelection() ?? "").trim())?.[0] ?? "";
}
