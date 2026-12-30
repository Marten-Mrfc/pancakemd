import { behavior, t } from "pancakemd/client";
import { scrollBox } from "./scroll-box";

/** A table, a formula or a diagram that scrolls can be reached and scrolled with the keyboard. */
export default behavior(".pc-table, .pc-math, .pc-math-inline, .pc-diagram-canvas", (box, { signal }) => scrollBox(box, { label: labelOf(box) }, signal));

function labelOf(box: Element): string {
	if (box.matches(".pc-table")) {
		return t("table.scroll");
	}
	return t(box.matches(".pc-diagram-canvas") ? "diagram.scroll" : "math.scroll");
}
