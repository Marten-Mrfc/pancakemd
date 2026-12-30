const TOAST_MS = 1600;

/** Writing aid in dev: Alt and a click on the image copies the position for the list. */
export async function copyPosition(stage: HTMLElement, event: MouseEvent): Promise<void> {
	const area = stage.getBoundingClientRect();
	const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
	const text = `[${percent((event.clientX - area.left) / area.width)}, ${percent((event.clientY - area.top) / area.height)}]`;
	const toast = document.createElement("output");
	toast.className = "pc-hotspots-toast";
	toast.textContent = await navigator.clipboard.writeText(text).then(
		() => `Copied ${text}`,
		() => text,
	);
	toast.style.left = `${event.clientX - area.left}px`;
	toast.style.top = `${event.clientY - area.top}px`;
	stage.append(toast);
	setTimeout(() => toast.remove(), TOAST_MS);
}
