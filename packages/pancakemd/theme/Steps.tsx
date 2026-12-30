import type { ComponentProps, RenderContext } from "pancakemd";
import { uid } from "./uid";

export default function Steps(props: ComponentProps, context: RenderContext) {
	const checkable = props.checkable || props.check;
	const start = Number(props.start);
	return (
		<div
			class="pc-steps"
			id={checkable ? String(props.id ?? uid(context, "steps")) : props.id}
			data-pc-steps={checkable ? "checkable" : undefined}
			style={start > 1 ? `--pc-steps-start: ${start - 1}` : undefined}
		>
			{props.children}
		</div>
	);
}
