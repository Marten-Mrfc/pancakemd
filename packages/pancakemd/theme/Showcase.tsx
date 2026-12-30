import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { isVisual } from "./actions";
import { type HtmlNode, parseHtml } from "./html";

interface Item {
	text: string;
	visual: string;
}

/**
 * Text beside what it is about. Every heading inside starts a new part, and its image, video or code goes to the other side.
 * With `scroll` the visual follows the text the reader is at; otherwise the reader picks a part.
 */
export default function Showcase(props: ComponentProps, context: RenderContext) {
	const items = split(parseHtml(props.children?.value ?? ""));
	if (items.length === 0) {
		context.warn("a showcase needs a heading for each part", "Start every part with ### and put an image or code block under it");
		return props.children ?? null;
	}
	return (
		<div class="pc-showcase" data-pc-showcase={props.scroll ? "scroll" : "pick"}>
			<div class="pc-showcase-parts" style={`--parts:${items.length}`}>
				{items.map(({ text, visual }, i) => (
					<div class="pc-showcase-part" data-active={i === 0 ? "" : undefined}>
						<div class="pc-showcase-text">{raw(text)}</div>
						{visual && <div class="pc-showcase-visual">{raw(visual)}</div>}
					</div>
				))}
			</div>
		</div>
	);
}

function split(nodes: HtmlNode[]): Item[] {
	const items: Item[] = [];
	for (const node of nodes) {
		if (/^h[2-6]$/.test(node.tag)) {
			items.push({ text: "", visual: "" });
		}
		const item = items.at(-1);
		if (item) {
			item[!item.visual && isVisual(node) ? "visual" : "text"] += node.outer;
		}
	}
	return items;
}
