/**
 * One choice of the reader, such as their system, shared by tabs, ::choose and :::only with the same key.
 * It is kept in localStorage under "pc-tabs:<key>" and announced with this event on document.
 */
const EVENT = "pancakemd:tabs";

interface Choice {
	key: string;
	value: string;
}

export function choose(key: string, value: string): void {
	remember(key, value);
	document.dispatchEvent(new CustomEvent<Choice>(EVENT, { detail: { key, value } }));
}

export function onChoice(key: string, signal: AbortSignal, run: (value: string) => void): void {
	document.addEventListener(
		EVENT,
		(event) => {
			const { detail } = event as CustomEvent<Choice>;
			if (detail.key === key) {
				run(detail.value);
			}
		},
		{ signal },
	);
}

function remember(key: string, value: string): void {
	const url = new URL(location.href);
	if (url.searchParams.has(key)) {
		url.searchParams.set(key, value);
		history.replaceState(history.state, "", url);
	}
	try {
		localStorage.setItem(`pc-tabs:${key}`, value);
	} catch {
		return;
	}
}
