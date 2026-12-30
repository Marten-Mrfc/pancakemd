import type { ComponentProps, RenderContext } from "pancakemd";
import { labelText } from "./label";

/** What the code above it gave: text, a picture or a table. Pages from a notebook have one below each cell. */
export default function Output(props: ComponentProps, { t }: RenderContext) {
	return (
		<div class="pc-output" role="group" aria-label={labelText(props, t("output"))}>
			{props.children}
		</div>
	);
}
