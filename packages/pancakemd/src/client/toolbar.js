import { startInspecting, stopInspecting } from "./inspect.js";
import { PANCAKE } from "./mascot.js";
import { offerPage } from "./new-page.js";
import { reopenOverlay } from "./overlay.js";
import { element, mount, openFile, problemView } from "./panel.js";
import { startWriting, stopWriting, writeWithAlt } from "./write.js";

const FOLLOW = "pc-dev-follow";
const HIDDEN = "pc-dev-hidden";

const STYLE = `
	.dot {
		position: fixed; inset: auto 12px 12px auto; z-index: 2147483000; display: grid; place-items: center;
		min-width: 32px; height: 32px; padding: 0 9px; border-radius: 16px; background: var(--bg);
		font-weight: 600; font-size: 13px; opacity: 0.6; box-shadow: 0 2px 8px rgb(0 0 0 / 0.15);
	}
	.dot svg { display: block; width: 22px; margin-inline: -3px; }
	.dot:hover, .dot:focus-visible, .dot[aria-expanded="true"], .dot.error, .dot.warning { opacity: 1; }
	.dot:hover { background: var(--raised); }
	.dot.error { color: var(--error); border-color: currentColor; }
	.dot.warning { color: var(--warning); border-color: currentColor; }
	[popover] {
		position: fixed; inset: auto 12px 52px auto; margin: 0; width: min(420px, calc(100vw - 24px)); max-height: min(70dvh, 560px);
		overflow: auto; padding: 16px; color: var(--text); background: var(--bg); border: 1px solid var(--line); border-radius: 12px;
		box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
	}
	h2 { font-size: 13px; color: var(--muted); font-weight: 600; margin-block: 16px 6px; }
	h2:first-child { margin-block-start: 0; }
	section { display: grid; gap: 6px; margin-block-end: 14px; }
	.message { overflow-wrap: anywhere; }
	.error .message { color: var(--error); }
	.warning .message { color: var(--warning); }
	.hint { color: var(--muted); }
	.row { display: flex; flex-wrap: wrap; gap: 8px; }
	label { display: flex; align-items: center; gap: 8px; margin-block-start: 14px; }
`;

let toolbar;
let details = { source: "", file: "", problems: [] };

export function followsEdits() {
	return sessionStorage.getItem(FOLLOW) === "yes";
}

export function updateToolbar(next) {
	details = next;
	writeWithAlt(fileOfPage);
	void offerPage(next);
	if (sessionStorage.getItem(HIDDEN) === "yes" && details.problems.length === 0) {
		return;
	}
	toolbar ??= createToolbar();
	const { dot, panel } = toolbar;
	const count = details.problems.length;
	const level = details.problems.some((problem) => problem.level === "error") ? "error" : count > 0 ? "warning" : "";
	dot.className = `dot ${level}`;
	if (count > 0) {
		dot.textContent = `${count} ${count === 1 ? "problem" : "problems"}`;
	} else {
		dot.innerHTML = PANCAKE;
	}
	dot.setAttribute("aria-label", count > 0 ? `${dot.textContent} on this page, PancakeMD dev tools` : "PancakeMD dev tools");
	if (panel.matches(":popover-open")) {
		fill(panel);
	}
}

function createToolbar() {
	const { root } = mount("pancakemd-toolbar", STYLE);
	const panel = element("div", { id: "panel", popover: "auto" });
	panel.setAttribute("role", "dialog");
	panel.setAttribute("aria-label", "PancakeMD dev tools");
	const dot = element("button", { type: "button", popoverTargetElement: panel });
	dot.setAttribute("aria-expanded", "false");
	panel.addEventListener("beforetoggle", (event) => {
		dot.setAttribute("aria-expanded", String(event.newState === "open"));
		if (event.newState === "open") {
			fill(panel);
		}
	});
	root.append(dot, panel);
	return { dot, panel };
}

const isWritten = ({ source }) => /\.(?:mdx?|markdown|[qr]md)$/i.test(source);
const fileOfPage = () => (isWritten(details) ? details.file : undefined);

function button(label, action) {
	const node = element("button", { type: "button", textContent: label });
	node.addEventListener("click", () => action(node));
	return node;
}

function fill(panel) {
	const { problems, source, file } = details;
	const follow = element("input", { type: "checkbox", checked: followsEdits() });
	follow.addEventListener("change", () => sessionStorage.setItem(FOLLOW, follow.checked ? "yes" : "no"));
	const errors = problems.some((problem) => problem.breaksPage);
	const isFile = isWritten(details);
	panel.replaceChildren(
		...(problems.length > 0 ? [element("h2", { textContent: "Problems on this page" }), ...problems.map(problemView)] : []),
		element("h2", { textContent: isFile ? source : "This page is generated" }),
		element(
			"div",
			{ class: "row" },
			isFile && button("Write on the page", () => {
				panel.hidePopover();
				stopInspecting();
				startWriting(fileOfPage);
			}),
			isFile && button("Open in your editor", (node) => openFile({ file }, node)),
			button("Find a component", () => {
				panel.hidePopover();
				stopWriting();
				startInspecting();
			}),
			errors && button("Show the error", () => {
				panel.hidePopover();
				reopenOverlay();
			}),
			button("Hide", () => {
				sessionStorage.setItem(HIDDEN, "yes");
				stopInspecting();
				stopWriting();
				panel.hidePopover();
				panel.getRootNode().host.remove();
				toolbar = undefined;
			}),
		),
		element("label", {}, follow, "Go to the page I am editing"),
	);
}
