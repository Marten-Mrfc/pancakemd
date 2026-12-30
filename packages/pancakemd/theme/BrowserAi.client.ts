import { behavior, loadStyles, t } from "pancakemd/client";
import type { Job } from "./ai-box";
import { isLargeDownload, modelState } from "./ai-models";

/** Shows what the AI of the browser can do with this page, once that browser says that it can. */
export default behavior<HTMLLIElement>("[data-pc-ai]", (item, { signal }) => {
	const job = item.dataset.pcAi as Job;
	const button = item.querySelector("button");
	const label = item.querySelector("[data-pc-ai-label]")?.textContent;
	if (!button || !label) {
		return;
	}
	const look = () =>
		modelState(job).then(async (state) => {
			if (state === "unavailable" || signal.aborted) {
				return;
			}
			const hint = item.querySelector<HTMLElement>("[data-pc-ai-hint]");
			if (hint) {
				hint.hidden = !(await isLargeDownload(job, state));
			}
			item.hidden = false;
			// Makes it an action in the search box too.
			button.dataset.pcAction = label;
		});
	const idle = window.requestIdleCallback ?? setTimeout;
	idle(() => void look().catch(() => {}));
	button.addEventListener(
		"click",
		() => {
			button.closest<HTMLElement>("[popover]")?.hidePopover();
			void Promise.all([import("./ai-box"), loadStyles("AiBox")]).then(([{ openAiBox }]) => openAiBox(job, label, t));
		},
		{ signal },
	);
});
