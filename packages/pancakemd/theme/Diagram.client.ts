import { behavior, t } from "pancakemd/client";

const MOST = 2.5;

export default behavior(".pc-diagram", (figure, { signal }) => {
	const svg = figure.querySelector<SVGSVGElement>(".pc-diagram-canvas > svg");
	const open = () => svg && enlarge(svg, figure.getAttribute("aria-label") ?? "");
	figure.querySelector(".pc-diagram-open")?.addEventListener("click", open, { signal });
});

/** Shows the drawing over the whole window, as large as fits. A wide one on a small screen keeps its size and scrolls. */
function enlarge(svg: SVGSVGElement, name: string): void {
	const { width, height } = svg.viewBox.baseVal;
	const room = Math.min((innerWidth - 48) / width, (innerHeight - 80) / height);
	const scale = Math.min(MOST, Math.max(1, room));
	const dialog = document.createElement("dialog");
	dialog.className = "pc-diagram-view";
	dialog.ariaLabel = name;
	dialog.innerHTML = `<button type="button" class="pc-diagram-open" aria-label="${t("zoom.close")}">×</button>${svg.outerHTML}`;
	const large = dialog.lastElementChild as SVGSVGElement;
	large.setAttribute("width", String(width * scale));
	large.setAttribute("height", String(height * scale));
	dialog.onclick = () => dialog.close();
	dialog.onclose = () => dialog.remove();
	document.body.append(dialog);
	dialog.showModal();
}
