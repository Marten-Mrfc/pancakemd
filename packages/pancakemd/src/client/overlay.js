import { BURNT } from "./mascot.js";
import { element, mount, openFile, sourceView } from "./panel.js";

const STYLE = `
	dialog {
		width: min(880px, calc(100vw - 32px)); max-width: none; max-height: none; margin: auto; padding: 0; overflow: visible;
		border: 0; background: none; color: inherit; outline: 0;
	}
	dialog:focus-visible { outline: 0; }
	dialog::backdrop { background: light-dark(rgb(23 32 48 / 0.45), rgb(5 7 10 / 0.7)); backdrop-filter: blur(5px); }
	.mascot { width: 116px; margin: 0 0 -17px 28px; pointer-events: none; }
	.mascot svg { display: block; }
	.card {
		display: flex; flex-direction: column; max-height: calc(100dvh - 170px); overflow: hidden; background: var(--bg);
		border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 32px 80px rgb(0 0 0 / 0.35);
	}
	header, footer { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 8px; padding: 14px 16px 14px 28px; }
	header { padding-block-end: 0; }
	.where { flex: 1; color: var(--error); font-size: 13px; font-weight: 600; }
	.count { color: var(--muted); font-size: 13px; font-variant-numeric: tabular-nums; }
	.icon { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-color: transparent; border-radius: 8px; color: var(--muted); }
	.icon svg { width: 18px; height: 18px; }
	.problem { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; padding: 4px 28px 24px; overflow: auto; }
	.message { font-size: 22px; font-weight: 650; line-height: 1.35; letter-spacing: -0.01em; overflow-wrap: anywhere; white-space: pre-wrap; }
	.message.long { font-size: 16px; line-height: 1.5; letter-spacing: 0; }
	.source { overflow: hidden; border: 1px solid var(--line); border-radius: 10px; background: var(--raised); }
	.bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 7px 8px 7px 14px; border-block-end: 1px solid var(--line); }
	.bar .path { min-width: 0; overflow-wrap: anywhere; color: var(--muted); }
	.bar .path b { color: var(--text); font-weight: 600; }
	.at-line { white-space: nowrap; }
	.source pre { padding: 12px 0; border-radius: 0; line-height: 1.75; }
	.source pre:focus-visible { outline-offset: -2px; }
	.source .hit { box-shadow: inset 3px 0 var(--error); }
	.at { text-decoration: underline wavy var(--error); text-decoration-thickness: 1.5px; text-underline-offset: 4px; }
	.hint { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 10px; padding: 12px 14px; border-radius: 10px; background: var(--tip); }
	.hint svg { width: 18px; height: 18px; margin-block-start: 1.5px; color: var(--focus); }
	.solid { flex: none; border-color: transparent; background: var(--solid); color: #fff; font-weight: 600; }
	.solid:hover { background: color-mix(in srgb, var(--solid), #000 15%); }
	footer { border-block-start: 1px solid var(--line); padding-block: 10px; color: var(--muted); font-size: 13px; }
	footer p { flex: 1 1 240px; }
	@media (max-width: 560px) {
		.mascot { width: 92px; margin: 0 0 -14px 16px; }
		header, footer { padding-inline: 16px 10px; }
		.problem { padding-inline: 16px; }
		.message { font-size: 18px; }
	}
	@media (max-height: 460px) {
		.mascot { display: none; }
		.card { max-height: calc(100dvh - 24px); }
	}
	@media (prefers-reduced-motion: no-preference) {
		dialog[open] .card { animation: rise 260ms cubic-bezier(0.2, 0, 0, 1); }
		dialog[open] .mascot { animation: land 420ms 90ms cubic-bezier(0.3, 1.4, 0.6, 1) backwards; }
		@keyframes rise { from { transform: translateY(14px); opacity: 0; } }
		@keyframes land { from { transform: translateY(-46px); opacity: 0; } }
	}
`;

const icon = (path) =>
	`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const BULB = icon("M15 14c.2-1 .7-1.7 1.5-2.5A6 6 0 1 0 7.5 11.5c.8.8 1.3 1.5 1.5 2.5M9 18h6M10 22h4");
const LONG_MESSAGE = 160;

let overlay;
let shown = "";

export function showOverlay(errors) {
	const key = JSON.stringify(errors);
	if (key === shown) {
		return;
	}
	hideOverlay();
	shown = key;
	overlay = mount("pancakemd-overlay", STYLE);
	const dialog = element("dialog", { tabIndex: -1 });
	dialog.setAttribute("aria-label", errors.length === 1 ? "This page has an error" : `${errors.length} errors`);
	let at = 0;
	const body = element("div", { class: "problem" });
	const count = element("span", { class: "count", role: "status" });
	const go = (step) => {
		at = (at + step + errors.length) % errors.length;
		body.replaceChildren(...problemParts(errors[at]));
		body.scrollTop = 0;
		count.textContent = `${at + 1} of ${errors.length}`;
	};
	go(0);
	const pager = errors.length > 1 && [iconButton("Previous error", "m15 6-6 6 6 6", () => go(-1)), count, iconButton("Next error", "m9 6 6 6-6 6", () => go(1))];
	const copy = element("button", { type: "button", textContent: "Copy error" });
	copy.addEventListener("click", () => copyText(asText(errors[at]), copy));
	dialog.append(
		element("div", { class: "mascot", innerHTML: BURNT, ariaHidden: "true" }),
		element(
			"div",
			{ class: "card" },
			element(
				"header",
				{},
				element("p", { class: "where", textContent: errors.length === 1 ? "This page has an error" : `This page has ${errors.length} errors` }),
				...(pager || []),
				iconButton("Close", "M18 6 6 18M6 6l12 12", () => dialog.close()),
			),
			body,
			element("footer", {}, element("p", { textContent: "Save a fix, and this goes away by itself." }), copy),
		),
	);
	dialog.addEventListener("keydown", ({ key, target }) => {
		if (errors.length > 1 && (key === "ArrowLeft" || key === "ArrowRight") && !target.matches("pre")) {
			go(key === "ArrowLeft" ? -1 : 1);
		}
	});
	overlay.root.append(dialog);
	open(dialog);
}

function problemParts(problem) {
	const { excerpt, message, hint, file } = problem;
	const editor = excerpt && element("button", { class: "solid", type: "button", textContent: "Open in editor" });
	editor?.addEventListener("click", () => openFile(excerpt, editor));
	const place = [excerpt?.line, excerpt?.line && excerpt.column].filter(Boolean).join(":");
	return [
		element("h2", { class: message.length > LONG_MESSAGE ? "message long" : "message", textContent: message }),
		file &&
			element(
				"div",
				{ class: "source" },
				element("div", { class: "bar" }, element("span", { class: "path mono" }, element("b", { textContent: file }), place && element("span", { class: "at-line", textContent: `:${place}` })), editor),
				excerpt && sourceView(excerpt),
			),
		hint && element("div", { class: "hint", innerHTML: BULB }, element("p", { textContent: hint })),
	].filter(Boolean);
}

function iconButton(label, path, action) {
	const button = element("button", { class: "icon", type: "button", innerHTML: icon(path), title: label, ariaLabel: label });
	button.addEventListener("click", action);
	return button;
}

/** For a chat, an issue or an assistant: what is wrong, where, and the lines around it. */
function asText({ message, hint, file, excerpt }) {
	const place = [file, excerpt?.line, excerpt?.line && excerpt.column].filter(Boolean).join(":");
	const lines = excerpt?.lines.map((text, i) => `${excerpt.start + i === excerpt.line ? ">" : " "} ${excerpt.start + i} | ${text}`);
	return [message, place, lines?.join("\n"), hint].filter(Boolean).join("\n\n");
}

async function copyText(text, button) {
	const isCopied = await navigator.clipboard?.writeText(text).then(() => true, () => false);
	button.textContent = isCopied ? "Copied" : "The browser did not allow it";
	setTimeout(() => {
		button.textContent = "Copy error";
	}, 2000);
}

/** The box gets the focus, not its first button, which would stand out for no reason. */
function open(dialog) {
	dialog.showModal();
	dialog.focus();
}

/** Shows a closed overlay again, for the toolbar. */
export function reopenOverlay() {
	const dialog = overlay?.root.querySelector("dialog");
	if (dialog && !dialog.open) {
		open(dialog);
	}
}

/** Says whether there was one. */
export function hideOverlay() {
	const isShown = overlay !== undefined;
	overlay?.host.remove();
	overlay = undefined;
	shown = "";
	return isShown;
}
