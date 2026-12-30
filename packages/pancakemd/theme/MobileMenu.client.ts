import { behavior, loadStyles } from "pancakemd/client";

/** How long a tap waits for the styles of the menu, in milliseconds. They are normally there long before it. */
const PATIENCE = 1000;

export default behavior<HTMLDialogElement>(".pc-menu", (dialog, { signal }) => {
	const opener = document.querySelector<HTMLElement>(".pc-menu-open");
	const sidebar = document.querySelector<HTMLElement>(".pc-sidebar");
	const home = sidebar?.parentElement;
	const place = dialog.querySelector(".pc-menu-sidebar");

	const move = (target: Element | null | undefined) => {
		if (!sidebar || !target || sidebar.parentElement === target) {
			return;
		}
		target.prepend(sidebar);
	};
	const prepare = () => void loadStyles("MenuBox");
	const open = async () => {
		await Promise.race([loadStyles("MenuBox"), new Promise((resolve) => setTimeout(resolve, PATIENCE))]);
		if (dialog.open || !opener?.checkVisibility()) {
			return;
		}
		move(place);
		dialog.showModal();
		dialog.scrollLeft = 0;
		dialog.querySelector(".pc-sidebar [aria-current]")?.scrollIntoView({ block: "center" });
	};
	opener?.addEventListener("click", () => void open(), { signal });
	opener?.addEventListener("pointerenter", prepare, { signal });
	opener?.addEventListener("focus", prepare, { signal });
	if (matchMedia("(max-width: 56rem)").matches) {
		setTimeout(prepare, PATIENCE);
	}
	dialog.addEventListener(
		"click",
		(event) => {
			const target = event.target as Element;
			if (target === dialog || target.closest(".pc-menu-close, a")) {
				dialog.close();
			}
		},
		{ signal },
	);
	// A finger, or a trackpad, has pushed the panel out of the screen.
	dialog.addEventListener("scrollend", (event) => event.target === dialog && Math.abs(dialog.scrollLeft) > 40 && dialog.close(), { signal });
	const observer = new ResizeObserver(() => {
		if (opener && getComputedStyle(opener).display === "none" && sidebar?.parentElement === place) {
			dialog.close();
			move(home);
		}
	});
	observer.observe(document.documentElement);
	return () => observer.disconnect();
});
