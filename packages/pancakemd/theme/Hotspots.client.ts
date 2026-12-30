import { behavior } from "pancakemd/client";
import { motion } from "./client-tools";

const HOVER_MS = 60;
const LEAVE_MS = 160;
const GAP = 10;

/** Uses .pc-hotspots-stage with the image and .pc-hotspots-pin buttons, each described by an item of .pc-hotspots-list. */
export default behavior(".pc-hotspots", (root, { signal, reducedMotion }) => {
	const stage = root.querySelector<HTMLElement>(".pc-hotspots-stage");
	const images = [...(stage?.querySelectorAll("img") ?? [])];
	if (!stage || images.length === 0) {
		return;
	}
	const pins = [...stage.querySelectorAll<HTMLElement>(".pc-hotspots-pin")];
	let open: { pin: HTMLElement; card: HTMLElement; entry: HTMLElement | null; isFixed: boolean } | undefined;
	let timer = 0;

	const later = (run: () => void, wait: number) => {
		clearTimeout(timer);
		timer = window.setTimeout(run, wait);
	};

	const close = () => {
		clearTimeout(timer);
		if (!open) {
			return;
		}
		const { pin, card, entry } = open;
		open = undefined;
		pin.setAttribute("aria-expanded", "false");
		entry?.removeAttribute("data-active");
		card.inert = true;
		card.animate({ opacity: 0 }, motion(card, "fast")).finished.finally(() => card.remove());
	};

	const show = (pin: HTMLElement, isFixed: boolean) => {
		clearTimeout(timer);
		if (open?.pin === pin) {
			open.isFixed ||= isFixed;
			return;
		}
		close();
		const entry = document.getElementById(pin.getAttribute("aria-describedby") ?? "");
		const card = document.createElement("div");
		card.className = "pc-hotspots-card pc-box";
		card.append(...[...(entry?.childNodes ?? [])].map((node) => node.cloneNode(true)));
		for (const element of card.querySelectorAll("[id]")) {
			element.removeAttribute("id");
		}
		pin.after(card);
		open = { pin, card, entry, isFixed };
		pin.setAttribute("aria-expanded", "true");
		entry?.setAttribute("data-active", "");
		place(stage, pin, card);
		if (isFixed && card.offsetWidth === 0) {
			entry?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
		}
	};

	const leave = () => later(() => open?.isFixed || close(), LEAVE_MS);
	const isInside = (target: EventTarget | null) =>
		target instanceof Node && (open?.pin.contains(target) || open?.card.contains(target));

	for (const pin of pins) {
		pin.addEventListener("pointerenter", (event) => {
			if (event.pointerType === "mouse" && !open?.isFixed) {
				later(() => show(pin, false), HOVER_MS);
			}
		}, { signal });
		pin.addEventListener("pointerleave", leave, { signal });
		pin.addEventListener("focus", () => pin.matches(":focus-visible") && show(pin, false), { signal });
		pin.addEventListener("click", () => (open?.pin === pin && open.isFixed ? close() : show(pin, true)), { signal });
	}
	stage.addEventListener("pointerover", (event) => open?.card.contains(event.target as Node) && clearTimeout(timer), { signal });
	stage.addEventListener("pointerout", (event) => open?.card.contains(event.target as Node) && leave(), { signal });
	stage.addEventListener("focusout", (event) => event.relatedTarget && !isInside(event.relatedTarget) && close(), { signal });
	document.addEventListener("pointerdown", (event) => open && !isInside(event.target) && close(), { signal });
	document.addEventListener("keydown", (event) => {
		if (event.key !== "Escape" || !open) {
			return;
		}
		if (open.card.contains(document.activeElement)) {
			open.pin.focus();
		}
		close();
	}, { signal });

	const fail = () => root.setAttribute("data-failed", "");
	for (const image of images) {
		if (image.complete && image.naturalWidth === 0 && image.currentSrc) {
			fail();
		}
		image.addEventListener("error", fail, { signal });
	}

	if (root.dataset.author !== undefined) {
		stage.addEventListener("click", async (event) => {
			if (event.altKey) {
				event.preventDefault();
				(await import("./hotspots-author")).copyPosition(stage, event);
			}
		}, { signal });
	}
	return () => clearTimeout(timer);
});

/** Below the pin, or above it when the screen has no room below, and never past the sides of the image. */
function place(stage: HTMLElement, pin: HTMLElement, card: HTMLElement): void {
	const area = stage.getBoundingClientRect();
	const point = pin.getBoundingClientRect();
	const { offsetWidth: width, offsetHeight: height } = card;
	const x = point.left + point.width / 2 - area.left;
	const left = Math.max(0, Math.min(x - width / 2, area.width - width));
	const isAbove = point.bottom + GAP + height > innerHeight && point.top - GAP - height > 0;
	const top = isAbove ? point.top - area.top - GAP - height : point.bottom - area.top + GAP;
	card.style.left = `${left}px`;
	card.style.top = `${top}px`;
}
