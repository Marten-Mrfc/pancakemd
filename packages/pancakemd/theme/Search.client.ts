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
			if (opening) {
				return;
			}
			if (!dialog.open) {
				opening = true;
				prepare();
				const stop = keepTyping();
				await Promise.race([loadStyles("SearchBox"), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
				const typed = stop();
				opening = false;
				dialog.showModal();
				input.value = typed || start || input.value;
				if (!typed) {
					input.select();
				}
			}
			const press = keepKeys(dialog);
			load().then(
				(ready) => {
					ready.opened();
					press();
				},
				() => {
					box = undefined;
					const status = dialog.querySelector(".pc-search-status");
					if (status) {
						status.textContent = t("search.broken");
					}
				},
			);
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

/** Catches what is typed between the shortcut and the moment the box is there. The returned function ends that. */
function keepTyping(): () => string {
	let text = "";
	const keep = (event: KeyboardEvent) => {
		if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			event.preventDefault();
			event.stopPropagation();
			text += event.key;
		}
	};
	document.addEventListener("keydown", keep, { capture: true });
	return () => {
		document.removeEventListener("keydown", keep, { capture: true });
		return text;
	};
}

/** Keeps the arrows and Enter that come before the script that answers them. The returned function presses them again. */
function keepKeys(dialog: HTMLDialogElement): () => void {
	const keys: KeyboardEvent[] = [];
	const keep = (event: KeyboardEvent) => {
		if (/^(Arrow(Up|Down)|Enter)$/.test(event.key)) {
			keys.push(event);
		}
	};
	dialog.addEventListener("keydown", keep);
	return () => {
		dialog.removeEventListener("keydown", keep);
		for (const event of dialog.open ? keys : []) {
			event.target?.dispatchEvent(new KeyboardEvent("keydown", event));
		}
	};
}

/** Text the reader selected on the page, when it is short enough to search for. */
function selected(): string {
	const text = String(getSelection() ?? "").trim();
	return text.length <= 60 && !text.includes("\n") ? text : "";
}
