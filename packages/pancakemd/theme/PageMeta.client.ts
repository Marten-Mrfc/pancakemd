import { behavior } from "pancakemd/client";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["year", 365],
	["month", 30],
	["week", 7],
	["day", 1],
];
const DAY = 86_400_000;

/**
 * Adds how long ago the page changed, which cannot be known when the page is built. It waits for the pointer, because
 * the browser needs a tenth of a second on a slow phone to prepare the words.
 */
export default behavior(".pc-updated time", (time, { signal }) => {
	const describe = () => {
		const days = Math.floor((Date.now() - Date.parse(time.getAttribute("datetime") ?? "")) / DAY);
		const [unit, size] = UNITS.find(([, size]) => days >= size) ?? ["day", 1];
		const words = new Intl.RelativeTimeFormat(document.documentElement.lang, { numeric: "auto" });
		time.title = words.format(-Math.floor(days / size), unit);
	};
	time.addEventListener("pointerenter", describe, { signal, once: true });
});
