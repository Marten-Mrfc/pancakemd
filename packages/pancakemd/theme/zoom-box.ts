import { t } from "pancakemd/client";
import { motion } from "./client-tools";
import { announce } from "./clipboard";
import { type View, clampView, wheelScale, zoomAt } from "./zoom-view";

/** Below this the image already has its full size. */
const WORTH_IT = 1.15;
const KEY_ZOOM = 1.4;
const KEY_MOVE = 60;
const TAP_PX = 5;

/** Shows an image as large as the screen allows. Loads when a reader is about to open one, like its styles in ZoomBox.css. */
export function enlarge(image: HTMLImageElement): void {
	const dialog = document.createElement("dialog");
	dialog.className = "pc-zoom";
	dialog.setAttribute("aria-label", image.alt || t("zoom.image"));
	const picture = (image.closest("picture") ?? image).cloneNode(true) as HTMLElement;
	const large = picture instanceof HTMLImageElement ? picture : (picture.querySelector("img") as HTMLImageElement);
	for (const name of ["data-pc-zoom", "role", "tabindex", "aria-label", "loading", "id"]) {
		large.removeAttribute(name);
	}
	for (const source of [large, ...picture.querySelectorAll("source")]) {
		source.sizes = "200vw";
	}
	large.draggable = false;
	const close = document.createElement("button");
	close.type = "button";
	close.className = "pc-zoom-close";
	close.setAttribute("aria-label", t("zoom.close"));
	close.textContent = "×";
	const caption = image.closest("figure")?.querySelector("figcaption")?.cloneNode(true) as HTMLElement | undefined;
	if (caption) {
		caption.className = "pc-zoom-caption";
	}
	const tools = document.createElement("div");
	tools.className = "pc-zoom-tools";
	const tool = (key: string, label: string, sign: string) => {
		const button = document.createElement("button");
		button.type = "button";
		button.dataset.key = key;
		button.title = label;
		button.setAttribute("aria-label", label);
		button.textContent = sign;
		return button;
	};
	const smaller = tool("-", t("zoom.out"), "−");
	const larger = tool("+", t("zoom.in"), "+");
	const arrows = [
		tool("ArrowLeft", t("zoom.left"), "←"),
		tool("ArrowUp", t("zoom.up"), "↑"),
		tool("ArrowDown", t("zoom.down"), "↓"),
		tool("ArrowRight", t("zoom.right"), "→"),
	];
	tools.append(smaller, larger, ...arrows);
	dialog.append(picture, close, tools, caption ?? "");
	document.body.append(dialog);

	const cancel = new AbortController();
	const { signal } = cancel;
	const natural = { width: Number(image.getAttribute("width")) || image.naturalWidth, height: Number(image.getAttribute("height")) || image.naturalHeight };
	const fit = () => {
		const below = caption ? 2 * caption.offsetHeight + 32 : 0;
		const room = Math.min((innerWidth - 32) / natural.width, (innerHeight - 32 - below) / natural.height);
		const scale = Math.min(room, Math.max(1, image.clientWidth / natural.width));
		large.style.width = `${natural.width * scale}px`;
		large.style.height = `${natural.height * scale}px`;
		caption?.style.setProperty("top", `calc(50% + ${(natural.height * scale) / 2}px)`);
	};
	let view: View = { scale: 1, x: 0, y: 0 };
	const limits = () => ({ width: large.offsetWidth, height: large.offsetHeight, screenWidth: innerWidth, screenHeight: innerHeight, natural: natural.width });
	const draw = (next: View, isSmooth = false) => {
		view = clampView(next, limits());
		large.style.transition = isSmooth ? "" : "none";
		large.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
		const isZoomed = view.scale > 1;
		dialog.toggleAttribute("data-zoomed", isZoomed);
		smaller.setAttribute("aria-disabled", String(!isZoomed));
		if (!isZoomed && arrows.some((arrow) => arrow === document.activeElement)) {
			larger.focus();
		}
		for (const arrow of arrows) {
			arrow.hidden = !isZoomed;
		}
	};
	const middle = (x: number, y: number) => ({ x: x - innerWidth / 2, y: y - innerHeight / 2 });

	const fly = (isOpening: boolean) => {
		const small = image.getBoundingClientRect();
		const box = large.getBoundingClientRect();
		const x = small.left + small.width / 2 - (box.left + box.width / 2) + view.x;
		const y = small.top + small.height / 2 - (box.top + box.height / 2) + view.y;
		const away = { transform: `translate(${x}px, ${y}px) scale(${small.width / large.offsetWidth})` };
		const here = { transform: large.style.transform || "none" };
		return large.animate(isOpening ? [away, here] : [here, away], motion(dialog, isOpening ? "slow" : "normal"));
	};
	const leave = () => {
		if (signal.aborted) {
			return;
		}
		cancel.abort();
		dialog.setAttribute("data-closing", "");
		fly(false).finished.finally(() => {
			dialog.close();
			dialog.remove();
			image.style.visibility = "";
			image.focus({ preventScroll: true });
		});
	};

	dialog.showModal();
	close.focus({ focusVisible: false } as FocusOptions);
	fit();
	draw(view);
	fly(true);
	image.style.visibility = "hidden";

	dialog.addEventListener("cancel", (event) => {
		event.preventDefault();
		leave();
	}, { signal });
	close.addEventListener("click", leave, { signal });
	addEventListener("resize", () => {
		fit();
		draw(view);
	}, { signal });
	dialog.addEventListener("wheel", (event) => {
		event.preventDefault();
		draw(zoomAt(view, view.scale * wheelScale(event), middle(event.clientX, event.clientY)));
	}, { signal, passive: false });
	const moves: Record<string, () => View> = {
		"+": () => zoomAt(view, view.scale * KEY_ZOOM, { x: 0, y: 0 }),
		"=": () => zoomAt(view, view.scale * KEY_ZOOM, { x: 0, y: 0 }),
		"-": () => zoomAt(view, view.scale / KEY_ZOOM, { x: 0, y: 0 }),
		"0": () => ({ scale: 1, x: 0, y: 0 }),
		ArrowLeft: () => ({ ...view, x: view.x + KEY_MOVE }),
		ArrowRight: () => ({ ...view, x: view.x - KEY_MOVE }),
		ArrowUp: () => ({ ...view, y: view.y + KEY_MOVE }),
		ArrowDown: () => ({ ...view, y: view.y - KEY_MOVE }),
	};
	const press = (key: string): boolean => {
		const before = view.scale;
		const move = moves[key];
		if (move) {
			draw(move(), true);
		}
		if (view.scale !== before) {
			announce(`${Math.round(view.scale * 100)}%`);
		}
		return move !== undefined;
	};
	dialog.addEventListener("keydown", (event) => {
		if (!event.ctrlKey && !event.metaKey && press(event.key)) {
			event.preventDefault();
		}
	}, { signal });
	/** For readers who cannot drag, pinch or turn a wheel. */
	tools.addEventListener("click", (event) => press((event.target as HTMLElement).dataset.key ?? ""), { signal });

	const pointers = new Map<number, { x: number; y: number }>();
	let travelled = 0;
	const spread = () => {
		const [a, b] = [...pointers.values()];
		return a && b ? { size: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : undefined;
	};
	dialog.addEventListener("pointerdown", (event) => {
		if ((event.target as Element).closest("button") || event.button !== 0) {
			return;
		}
		if (pointers.size === 0) {
			travelled = 0;
		}
		dialog.setPointerCapture(event.pointerId);
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
	}, { signal });
	dialog.addEventListener("pointermove", (event) => {
		const last = pointers.get(event.pointerId);
		if (!last) {
			return;
		}
		const before = spread();
		const step = { x: event.clientX - last.x, y: event.clientY - last.y };
		travelled += Math.abs(step.x) + Math.abs(step.y);
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		const after = spread();
		if (before && after) {
			const zoomed = zoomAt(view, (view.scale * after.size) / before.size, middle(before.x, before.y));
			draw({ ...zoomed, x: zoomed.x + after.x - before.x, y: zoomed.y + after.y - before.y });
			return;
		}
		if (view.scale > 1) {
			draw({ ...view, x: view.x + step.x, y: view.y + step.y });
		}
	}, { signal });
	const release = (event: PointerEvent) => {
		if (!pointers.delete(event.pointerId) || pointers.size > 0 || travelled > TAP_PX || event.type === "pointercancel") {
			return;
		}
		const box = large.getBoundingClientRect();
		const isOnImage = event.clientX > box.left && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom;
		const full = natural.width / large.offsetWidth;
		if (isOnImage && view.scale === 1 && full > WORTH_IT) {
			draw(zoomAt(view, full, middle(event.clientX, event.clientY)), true);
			return;
		}
		leave();
	};
	dialog.addEventListener("pointerup", release, { signal });
	dialog.addEventListener("pointercancel", release, { signal });
}
