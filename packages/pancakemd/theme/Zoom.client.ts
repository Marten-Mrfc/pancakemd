import { behavior, loadStyles, t } from "pancakemd/client";

const WORTH_IT = 1.15;
const SKIP = "a, button, summary, .pc-compare, .pc-hotspots, .pc-video, .pc-icon, [data-zoom='false']";

/** Images in the text that are larger than the space they get can be opened. Put data-zoom="false" around one to stop that. */
export default behavior<HTMLImageElement>(".pc-content img", (image, { signal }) => {
	if (image.closest(SKIP)) {
		return;
	}
	const update = () => {
		const full = Number(image.getAttribute("width")) || image.naturalWidth;
		const canZoom = image.clientWidth > 0 && full > image.clientWidth * WORTH_IT;
		if (canZoom === (image.dataset.pcZoom !== undefined)) {
			return;
		}
		if (!canZoom) {
			for (const name of ["data-pc-zoom", "role", "tabindex", "aria-label"]) {
				image.removeAttribute(name);
			}
			return;
		}
		image.dataset.pcZoom = "";
		image.setAttribute("role", "button");
		image.setAttribute("tabindex", "0");
		image.setAttribute("aria-label", image.alt ? t("zoom.name", { name: image.alt }) : t("zoom"));
	};
	const isZoomable = () => image.dataset.pcZoom !== undefined;
	const load = () => Promise.all([import("./zoom-box"), loadStyles("ZoomBox")]);
	const open = () => void load().then(([{ enlarge }]) => signal.aborted || document.querySelector(".pc-zoom") || enlarge(image));
	const prepare = () => void (isZoomable() && load().catch(() => {}));
	const observer = new ResizeObserver(update);
	observer.observe(image);
	image.addEventListener("pointerenter", prepare, { signal });
	image.addEventListener("focus", prepare, { signal });
	image.addEventListener("click", () => isZoomable() && open(), { signal });
	image.addEventListener(
		"keydown",
		(event) => {
			if (isZoomable() && (event.key === "Enter" || event.key === " ")) {
				event.preventDefault();
				open();
			}
		},
		{ signal },
	);
	return () => observer.disconnect();
});
