import { behavior } from "pancakemd/client";
import { applyTheme } from "./theme-state";

const KEY = "pc-theme";
const system = matchMedia("(prefers-color-scheme: dark)");

/** Switches between light and dark. Choosing what the system uses clears the choice, so the page follows the system again. */
export default behavior<HTMLButtonElement>(".pc-theme", (button, { signal, reducedMotion }) => {
	const root = document.documentElement;
	let latest: ViewTransition | undefined;
	const isDark = () => (root.dataset.pcTheme ? root.dataset.pcTheme === "dark" : system.matches);
	const show = () => button.setAttribute("aria-pressed", String(isDark()));
	const set = (dark: boolean) => {
		const theme = dark ? "dark" : "light";
		root.dataset.pcTheme = theme;
		try {
			if (dark === system.matches) {
				localStorage.removeItem(KEY);
			} else {
				localStorage.setItem(KEY, theme);
			}
			applyTheme();
		} catch {}
		show();
	};

	button.addEventListener(
		"click",
		() => {
			const next = !isDark();
			if (!document.startViewTransition || reducedMotion()) {
				set(next);
				return;
			}
			const from = button.getBoundingClientRect();
			root.style.setProperty("--pc-from", `${from.left + from.width / 2}px ${from.top + from.height / 2}px`);
			root.dataset.pcSwitching = next ? "dark" : "light";
			const transition = document.startViewTransition(() => set(next));
			latest = transition;
			void transition.ready.catch(() => {});
			void transition.finished.finally(() => {
				if (latest !== transition) {
					return;
				}
				delete root.dataset.pcSwitching;
				root.style.removeProperty("--pc-from");
			});
		},
		{ signal },
	);
	const follow = () => {
		applyTheme();
		show();
	};
	addEventListener("storage", follow, { signal });
	/** A page the browser prepared may have been drawn before the reader switched. */
	document.addEventListener("prerenderingchange", follow, { signal });
	system.addEventListener("change", show, { signal });
	show();
});
