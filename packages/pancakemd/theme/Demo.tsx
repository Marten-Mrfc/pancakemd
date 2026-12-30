import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { attribute, parseHtml } from "./html";

/** Shows its content, and below it the Markdown that made it. The engine adds that source as the last block. */
export default function Demo({ children }: ComponentProps, context: RenderContext) {
	const html = children?.value ?? "";
	const source = parseHtml(html).findLast(({ tag }) => tag === "figure");
	const result = (source ? html.slice(0, source.start) : html).trim();
	if (!result) {
		context.warn("a demo needs something to show", "Write the example between :::demo and :::");
		return null;
	}
	return (
		<div class="pc-demo">
			<div class="pc-demo-result pc-box" data-alone={isAlone(result) ? "" : undefined}>{raw(result)}</div>
			{source && raw(source.outer)}
		</div>
	);
}

/** Whether the result is one thing with a frame of its own. */
function isAlone(result: string): boolean {
	const [first, ...others] = parseHtml(result).filter(({ outer }) => outer.trim() !== "");
	return first !== undefined && others.length === 0 && /(?:^| )pc-(?:tool|files)(?: |$)/.test(attribute(first.attributes, "class") ?? "");
}
