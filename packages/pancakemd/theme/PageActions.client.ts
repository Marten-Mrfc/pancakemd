import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";

/** Reads the Markdown early, because Safari only lets a page copy right after a click. */
export default behavior<HTMLElement>(".pc-actions", (actions, { signal }) => {
	const button = actions.querySelector<HTMLAnchorElement>("[data-pc-copy-page]");
	const menu = actions.querySelector<HTMLElement>(".pc-actions-menu");
	if (!button || !menu) {
		return;
	}
	let text: Promise<string> | undefined;
	const load = () => {
		text ??= read(button.href);
		text.catch(() => {
			text = undefined;
		});
		return text;
	};
	button.setAttribute("role", "button");
	for (const event of ["pointerenter", "focus"]) {
		button.addEventListener(event, () => void load().catch(() => {}), { signal });
	}
	button.addEventListener(
		"click",
		(event) => {
			if (event.ctrlKey || event.metaKey || event.shiftKey) {
				return;
			}
			event.preventDefault();
			load().then(
				(markdown) => copy(markdown, button),
				() => location.assign(button.href),
			);
		},
		{ signal },
	);
	button.addEventListener(
		"keydown",
		(event) => {
			if (event.key === " ") {
				event.preventDefault();
				button.click();
			}
		},
		{ signal },
	);
	menu.addEventListener("click", (event) => event.target instanceof Element && event.target.closest("a") && menu.hidePopover(), { signal });
	menu.addEventListener(
		"keydown",
		(event) => {
			const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
			if (!step) {
				return;
			}
			event.preventDefault();
			const links = [...menu.querySelectorAll<HTMLElement>("li:not([hidden]) > *")];
			const at = links.findIndex((link) => link === document.activeElement);
			links.at((at + step) % links.length)?.focus();
		},
		{ signal },
	);
});

async function read(url: string): Promise<string> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`${response.status} for ${url}`);
	}
	return response.text();
}
