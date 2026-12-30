import { behavior } from "pancakemd/client";

const STEP = 2;
const LARGE_STEP = 10;
const TOUCH_SLOP = 6;

/** Uses .pc-compare around an input.pc-compare-range. The position is the custom property --pc-compare-at, from 0 to 100. */
export default behavior(".pc-compare", (root, { signal }) => {
	const range = root.querySelector<HTMLInputElement>(".pc-compare-range");
	const handle = root.querySelector<HTMLElement>(".pc-compare-handle");
	if (!range || !handle) {
		return;
	}
	const isVertical = root.dataset.orientation === "vertical";
	const followsPointer = root.dataset.hover !== undefined;
	const grip = root.dataset.kind === "images" ? root : handle;

	const update = () => {
		root.style.setProperty("--pc-compare-at", range.value);
		range.setAttribute("aria-valuetext", `${range.value}% ${range.dataset.name}`);
	};
	const set = (value: number) => {
		range.value = String(Math.round(value));
		update();
	};
	const follow = (event: PointerEvent) => {
		const box = root.getBoundingClientRect();
		set(100 * (isVertical ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width));
	};
	let pressed: { x: number; y: number } | undefined;
	const isDragging = () => root.dataset.dragging !== undefined;
	const stop = () => {
		pressed = undefined;
		root.removeAttribute("data-dragging");
	};

	// Tab can reach a button on the side that is covered, which then has to come into view.
	root.addEventListener(
		"focusin",
		({ target }) => {
			const side = (target as Element).closest(".pc-compare-side");
			if (side && (target as Element).matches(":focus-visible")) {
				set(side.matches(".pc-compare-before") ? 100 : 0);
			}
		},
		{ signal },
	);
	range.addEventListener("input", update, { signal });
	range.addEventListener(
		"keydown",
		(event) => {
			const step = keyStep(event.key, isVertical);
			if (step !== undefined) {
				event.preventDefault();
				set(range.valueAsNumber + step);
			}
		},
		{ signal },
	);
	grip.addEventListener(
		"pointerdown",
		(event) => {
			if (event.button !== 0 || event.altKey) {
				return;
			}
			grip.setPointerCapture(event.pointerId);
			range.focus({ preventScroll: true });
			pressed = { x: event.clientX, y: event.clientY };
			if (event.pointerType === "mouse") {
				follow(event);
				root.dataset.dragging = "";
			}
		},
		{ signal },
	);
	root.addEventListener(
		"pointermove",
		(event) => {
			const moved = pressed ? (isVertical ? event.clientY - pressed.y : event.clientX - pressed.x) : 0;
			if (Math.abs(moved) > TOUCH_SLOP) {
				root.dataset.dragging = "";
			}
			if (isDragging() || (followsPointer && event.pointerType === "mouse")) {
				follow(event);
			}
		},
		{ signal },
	);
	grip.addEventListener(
		"pointerup",
		(event) => {
			if (pressed) {
				stop();
				follow(event);
			}
		},
		{ signal },
	);
	grip.addEventListener("pointercancel", stop, { signal });

	update();
});

/** Every key moves the handle the way it points. Home and End are left to the browser. */
function keyStep(key: string, isVertical: boolean): number | undefined {
	switch (key) {
		case "ArrowLeft":
			return -STEP;
		case "ArrowRight":
			return STEP;
		case "ArrowUp":
			return isVertical ? -STEP : STEP;
		case "ArrowDown":
			return isVertical ? STEP : -STEP;
		case "PageUp":
			return isVertical ? -LARGE_STEP : LARGE_STEP;
		case "PageDown":
			return isVertical ? LARGE_STEP : -LARGE_STEP;
		default:
			return undefined;
	}
}
