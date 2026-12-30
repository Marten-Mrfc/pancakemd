import { behavior } from "pancakemd/client";
import { SIDEBAR_WIDTHS, applySidebarEdge } from "./sidebar-edge-state";

const WIDTH = "pc-sidebar-width";
const STEP = 16;
/** A hand that shakes moves this many pixels in a click. */
const SLIP = 3;
/** A click makes the sidebar this much wider, for readers who cannot drag. After the widest comes the narrowest. */
const JUMP = 72;

export default behavior(".pc-edge", (edge, { signal, reducedMotion }) => {
	const root = document.documentElement;
	const toggle = edge.querySelector<HTMLButtonElement>(".pc-edge-toggle");
	const handle = edge.querySelector<HTMLElement>(".pc-edge-handle");
	const slot = edge.parentElement;
	if (!toggle || !handle || !slot) {
		return;
	}
	const show = () => toggle.setAttribute("aria-pressed", String(root.hasAttribute("data-pc-focus")));
	// Asking for the width here would make the browser lay out the page an extra time while it loads.
	const observer = new ResizeObserver(() => {
		if (slot.offsetWidth > 0) {
			handle.setAttribute("aria-valuenow", String(Math.round(slot.offsetWidth)));
		}
	});
	observer.observe(slot);
	const store = (area: Storage, key: string, value: string | undefined) => {
		try {
			value === undefined ? area.removeItem(key) : area.setItem(key, value);
		} catch {}
	};
	const resize = (width: number) => {
		const next = Math.round(Math.min(SIDEBAR_WIDTHS.max, Math.max(SIDEBAR_WIDTHS.min, width)));
		root.style.setProperty("--pc-sidebar-width", `${next}px`);
		handle.setAttribute("aria-valuenow", String(next));
		return String(next);
	};
	const reset = () => {
		root.style.removeProperty("--pc-sidebar-width");
		store(localStorage, WIDTH, undefined);
		show();
	};
	const flip = () => {
		const change = () => {
			store(sessionStorage, "pc-focus", root.toggleAttribute("data-pc-focus") ? "1" : undefined);
			show();
		};
		if (!document.startViewTransition || reducedMotion()) {
			change();
			return;
		}
		void document.startViewTransition(change).ready.catch(() => {});
	};
	/** Towards the end of the line is wider, so from right to left the pointer counts the other way around. */
	const direction = () => (getComputedStyle(slot).direction === "rtl" ? -1 : 1);

	toggle.addEventListener("click", flip, { signal });
	document.addEventListener(
		"keydown",
		(event) => {
			if (event.code !== "Backslash" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || !slot.checkVisibility()) {
				return;
			}
			event.preventDefault();
			flip();
		},
		{ signal },
	);
	handle.addEventListener(
		"pointerdown",
		(event) => {
			if (event.button !== 0) {
				return;
			}
			event.preventDefault();
			const from = { x: event.clientX, width: slot.offsetWidth };
			let width: string | undefined;
			handle.setPointerCapture(event.pointerId);
			handle.onpointermove = ({ clientX }) => {
				const moved = clientX - from.x;
				if (width || Math.abs(moved) > SLIP) {
					width = resize(from.width + moved * direction());
				}
			};
			handle.onlostpointercapture = () => {
				handle.onpointermove = null;
				store(localStorage, WIDTH, width ?? resize(from.width < SIDEBAR_WIDTHS.max ? from.width + JUMP : 0));
			};
		},
		{ signal },
	);
	handle.addEventListener("dblclick", reset, { signal });
	handle.addEventListener(
		"keydown",
		(event) => {
			const steps: Record<string, number> = { ArrowRight: STEP * direction(), ArrowLeft: -STEP * direction() };
			const step = steps[event.key];
			if (event.key === "Home") {
				reset();
			} else if (step) {
				store(localStorage, WIDTH, resize(slot.offsetWidth + step));
			} else {
				return;
			}
			event.preventDefault();
		},
		{ signal },
	);
	document.addEventListener(
		"prerenderingchange",
		() => {
			applySidebarEdge();
			show();
		},
		{ signal },
	);
	show();
	return () => observer.disconnect();
});
