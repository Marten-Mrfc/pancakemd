import { element, mount, openFile } from "./panel.js";

const MARK = "data-pc-component";
const STYLE = `
	.frame { position: fixed; z-index: 2147483001; pointer-events: none; border: 2px solid var(--focus); border-radius: 4px; }
	.bar {
		position: fixed; inset: auto 12px 12px 12px; margin-inline: auto; width: fit-content; max-width: calc(100vw - 24px); z-index: 2147483002;
		display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 14px; background: var(--bg);
		border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
	}
	.name { font-weight: 600; }
	.what { color: var(--muted); overflow-wrap: anywhere; }
`;

let stop;

export function stopInspecting() {
	stop?.();
}

/** Point at a part of the page to see which component makes it. Click to keep it, Escape to leave. */
export async function startInspecting() {
	stopInspecting();
	const sources = await (await fetch("/__pancakemd/components.json")).json();
	const { host, root } = mount("pancakemd-inspect", STYLE);
	const frame = element("div", { class: "frame", hidden: true });
	const name = element("span", { class: "name", textContent: "Point at a part of the page" });
	const what = element("span", { class: "what", textContent: "Click to keep it, Escape to stop" });
	const open = element("button", { type: "button", hidden: true });
	const close = element("button", { type: "button", textContent: "Stop" });
	const bar = element("div", { class: "bar" }, name, what, open, close);
	bar.setAttribute("role", "status");
	root.append(frame, bar);
	const controller = new AbortController();
	const { signal } = controller;
	let kept = false;
	let current;

	const show = (target) => {
		current = target;
		const component = target.getAttribute(MARK);
		const box = target.getBoundingClientRect();
		Object.assign(frame.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
		frame.hidden = false;
		name.textContent = component;
		const { own, file } = sources[component] ?? {};
		what.textContent = own ? "your component" : `default, change it with: pancakemd eject ${component}`;
		open.hidden = !file;
		open.textContent = own ? "Edit" : "View source";
		open.onclick = () => openFile({ file }, open);
	};
	const find = (event) => event.target instanceof Element && event.target !== host && event.target.closest(`body [${MARK}]`);
	const point = (event) => {
		const target = find(event);
		if (target && !kept) {
			show(target);
		}
	};
	document.addEventListener("pointermove", point, { signal, passive: true });
	document.addEventListener("focusin", point, { signal });
	document.addEventListener("scroll", () => current && show(current), { signal, passive: true, capture: true });
	document.addEventListener(
		"click",
		(event) => {
			const target = find(event);
			if (!target) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			kept = !kept || target !== current;
			show(target);
		},
		{ signal, capture: true },
	);
	document.addEventListener("keydown", (event) => event.key === "Escape" && stopInspecting(), { signal });
	close.addEventListener("click", stopInspecting);
	stop = () => {
		controller.abort();
		host.remove();
		stop = undefined;
	};
}
