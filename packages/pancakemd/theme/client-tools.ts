/** Keeps a value per element id while the page is open, so a live edit that replaces the element does not lose it. */
export function remember<T>(): { get(element: Element): T | undefined; set(element: Element, value: T): void } {
	const values = new Map<string, T>();
	return {
		get: (element) => values.get(element.id),
		set: (element, value) => void values.set(element.id, value),
	};
}

/** Duration and curve for element.animate(), read from the motion tokens. Reduced motion makes the duration 1 ms. */
export function motion(element: Element, speed: "fast" | "normal" | "slow", curve = "ease"): KeyframeAnimationOptions {
	const style = getComputedStyle(element);
	const time = style.getPropertyValue(`--pc-${speed}`).trim();
	return {
		duration: (Number.parseFloat(time) || 0) * (time.endsWith("ms") ? 1 : 1000),
		easing: style.getPropertyValue(`--pc-${curve}`).trim() || "ease",
	};
}

/** Runs once when the element first comes into view. */
export function onceVisible(element: Element, signal: AbortSignal, run: () => void, threshold = 0.6): void {
	const observer = new IntersectionObserver(
		(entries) => {
			if (entries.some((entry) => entry.isIntersecting)) {
				observer.disconnect();
				run();
			}
		},
		{ threshold },
	);
	observer.observe(element);
	signal.addEventListener("abort", () => observer.disconnect());
}
