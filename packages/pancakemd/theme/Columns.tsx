import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { parseHtml } from "./html";

const MAX = 4;

/** Columns, written as <Column> parts or as one text with "---" between the columns. */
export default function Columns(props: ComponentProps, context: RenderContext) {
	const parts = context.slot?.children?.slots?.filter((slot) => /^column$/i.test(slot.name)).length ?? 0;
	const columns = parts > 0 ? undefined : split(props.children?.value ?? "");
	const count = Math.min(Number(props.cols) || (columns?.length ?? parts), MAX);
	return (
		<div class="pc-columns" style={`--pc-columns: ${Math.max(count, 1)}`}>
			{columns ? columns.map((html) => <div class="pc-column pc-box">{raw(html)}</div>) : props.children}
		</div>
	);
}

function split(html: string): string[] {
	const columns = [""];
	for (const node of parseHtml(html)) {
		if (node.tag === "hr") {
			columns.push("");
			continue;
		}
		columns[columns.length - 1] += node.outer;
	}
	return columns;
}
