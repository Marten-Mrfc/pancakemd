import { behavior, t } from "pancakemd/client";
import { announce } from "./clipboard";

/** Shows only the posts with the chosen tag, and keeps the choice in the address so that it can be shared. */
export default behavior(".pc-posts", (root, { signal }) => {
	const buttons = [...root.querySelectorAll<HTMLButtonElement>(".pc-posts-filter button")];
	const posts = [...root.querySelectorAll<HTMLElement>(".pc-post")];
	const show = (tag: string) => {
		for (const button of buttons) {
			button.setAttribute("aria-pressed", String(button.dataset.tag === tag));
		}
		for (const post of posts) {
			post.hidden = tag !== "" && !(post.dataset.tags ?? "").split(" ").includes(tag);
		}
	};
	const asked = new URLSearchParams(location.search).get("tag") ?? "";
	if (asked && buttons.some((button) => button.dataset.tag === asked)) {
		show(asked);
	}
	for (const button of buttons) {
		button.addEventListener(
			"click",
			() => {
				const tag = button.dataset.tag ?? "";
				const address = new URL(location.href);
				address.searchParams.delete("tag");
				if (tag) {
					address.searchParams.set("tag", tag);
				}
				history.replaceState(history.state, "", address);
				show(tag);
				announce(t("update.count", { number: posts.filter((post) => !post.hidden).length, total: posts.length }));
			},
			{ signal },
		);
	}
});
