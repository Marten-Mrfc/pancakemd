import type { ComponentProps, RenderContext } from "pancakemd";
import { labelText } from "./label";

export default function Since(props: ComponentProps, context: RenderContext) {
	const version = labelText(props, String(props.v ?? props.version ?? ""));
	if (!version) {
		context.warn("a :since has no version", "Write :since[1.4]");
		return null;
	}
	return <span class="pc-since">{context.t("since", { version })}</span>;
}
