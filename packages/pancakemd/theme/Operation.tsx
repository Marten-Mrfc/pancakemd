import { type ComponentProps, raw } from "pancakemd";
import { attribute, findNode } from "./html";

/** One API call. Its samples stand beside the text when there is room, and after the introduction when there is not. */
export default function Operation(props: ComponentProps) {
	const html = props.children?.compact ?? "";
	const samples = findNode(html, (node) => attribute(node.attributes, "class") === "pc-operation-samples");
	if (!samples) {
		return <div class="pc-operation">{props.children}</div>;
	}
	return (
		<div class="pc-operation" data-pc-operation-samples={props.overview ? "overview" : "samples"}>
			<div class="pc-operation-intro">{raw(html.slice(0, samples.start))}</div>
			{raw(samples.outer)}
			<div class="pc-operation-details">{raw(html.slice(samples.start + samples.outer.length))}</div>
		</div>
	);
}
