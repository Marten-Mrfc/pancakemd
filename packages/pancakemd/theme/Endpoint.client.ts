import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";

export default behavior(".pc-endpoint-bar", (bar, { signal }) => {
	const button = bar.querySelector<HTMLButtonElement>(":scope > .pc-copy");
	const address = `${bar.dataset.server ?? ""}${bar.querySelector(".pc-endpoint-path")?.textContent ?? ""}`;
	button?.addEventListener("click", () => void copy(address, button), { signal });
});
