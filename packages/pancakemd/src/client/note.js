import { ASLEEP, TOSSED } from "./mascot.js";
import { element, mount } from "./panel.js";

const STYLE = `
	.note {
		position: fixed; inset: auto auto 16px 50%; z-index: 2147483000; display: flex; align-items: center; gap: 12px; translate: -50% 0;
		width: max-content; max-width: calc(100vw - 32px); padding: 8px 20px 8px 14px; pointer-events: none;
		background: var(--bg); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
	}
	.note svg { display: block; width: 48px; height: 52px; }
	.note strong { display: block; }
	.note span { color: var(--muted); }
	@media (prefers-reduced-motion: no-preference) {
		.note { animation: rise 260ms cubic-bezier(0.2, 0, 0, 1); }
		@keyframes rise { from { transform: translateY(16px); opacity: 0; } }
	}
`;
const FIXED_FOR = 2600;

let host;

function show(picture, title, text) {
	host?.remove();
	const note = mount("pancakemd-note", STYLE);
	const words = element("p", {}, element("strong", { textContent: title }), element("span", { textContent: text }));
	const box = element("div", { class: "note", role: "status" }, element("div", { innerHTML: picture, ariaHidden: "true" }), words);
	note.root.append(box);
	host = note.host;
	return note.host;
}

/** After an error, so that the writer knows that the fix worked. */
export function noteFixed() {
	const shown = show(TOSSED, "Fixed", "The page works again.");
	setTimeout(() => shown.remove(), FIXED_FOR);
}

/** Stays until the server is back, which loads the page again. */
export function noteStopped() {
	show(ASLEEP, "The dev server has stopped", "This page comes back when it runs again.");
}
