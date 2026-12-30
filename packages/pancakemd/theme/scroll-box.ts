interface Box {
	label: string;
	/** Runs when the size changes, with whether something is wider than the box. */
	onResize?: (isWide: boolean) => void;
}

const boxes = new Map<Element, Box>();

/** One observer for all boxes measures them all before it changes any, so the browser lays out the page only once. */
const observer = new ResizeObserver((entries) => {
	const measured = entries.map(({ target }) => ({
		target,
		isWide: target.scrollWidth > target.clientWidth + 1,
		isTall: target.scrollHeight > target.clientHeight + 1,
	}));
	for (const { target, isWide, isTall } of measured) {
		const box = boxes.get(target);
		if (box) {
			setReachable(target, isWide || isTall ? box.label : undefined);
			box.onResize?.(isWide);
		}
	}
});

/** Lets the keyboard reach and scroll an element as long as its content does not fit. */
export function scrollBox(element: Element, box: Box, signal: AbortSignal): void {
	boxes.set(element, box);
	observer.observe(element);
	signal.addEventListener("abort", () => {
		observer.unobserve(element);
		boxes.delete(element);
	});
}

function setReachable(element: Element, label: string | undefined): void {
	const attributes = { tabindex: "0", role: "group", "aria-label": label ?? "" };
	for (const [name, value] of Object.entries(attributes)) {
		if (label === undefined) {
			element.removeAttribute(name);
		} else {
			element.setAttribute(name, value);
		}
	}
}
