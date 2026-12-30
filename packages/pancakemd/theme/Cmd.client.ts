import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";

export default behavior(".pc-cmd[data-copy]", (chip, { signal }) => {
	chip.addEventListener("click", () => void copy(chip.dataset.copy ?? "", chip), { signal });
});
