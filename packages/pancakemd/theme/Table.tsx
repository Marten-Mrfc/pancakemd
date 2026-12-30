import { type ComponentProps, type RenderContext, type Translate, raw, toHtml } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";

const Icon = component("Icon");

const MARKS: Record<string, { icon: string; tone: string }> = {
	yes: { icon: "check", tone: "success" },
	no: { icon: "minus", tone: "note" },
	partly: { icon: "circle-dashed", tone: "warning" },
};

const WORDS: Record<string, string> = {
	yes: "yes",
	"✓": "yes",
	"✔": "yes",
	"✅": "yes",
	no: "no",
	"✗": "no",
	"✘": "no",
	"❌": "no",
	partly: "partly",
	partial: "partly",
	"~": "partly",
};

/** An empty title, such as the corner of a comparison, is not the name of a column. */
const EMPTY_HEAD = /<th([^>]*)><\/th>/g;

const CELL = /<td([^>]*)>([^<]*)<\/td>/g;

/** In a comparison the first cell says what its row is about. */
const ROW_NAME = /(<tr[^>]*>\s*)<td([^>]*)>(?!<\/td>)([\s\S]*?)<\/td>/g;

/** Extras for a Markdown table: a caption, sorting, a fixed header, and marks for a comparison. */
export default function Table(props: ComponentProps, context: RenderContext) {
	const html = (props.children?.value ?? "").replace(EMPTY_HEAD, "<td$1></td>");
	if (!html.includes("<table")) {
		context.warn("a :::table block has no table inside");
		return <div>{props.children}</div>;
	}
	const caption = labelHtml(props).value;
	const marked = props.compare
		? html.replace(CELL, (cell: string, attributes: string, text: string) => mark(cell, attributes, text, context.t)).replace(ROW_NAME, '$1<th scope="row"$2>$3</th>')
		: html;
	const height = props.height ? String(props.height).replace(/^\d+$/, "$&px") : props.sticky ? "70vh" : undefined;
	return (
		<div
			class="pc-table-extra"
			data-pc-sortable={props.sortable ? "" : undefined}
			data-compare={props.compare ? "" : undefined}
			style={height ? `--pc-table-height: ${height}` : undefined}
			data-sticky={height ? "" : undefined}
		>
			{raw(caption ? marked.replace(/<table[^>]*>/, (tag) => `${tag}<caption>${caption}</caption>`) : marked)}
		</div>
	);
}

function mark(cell: string, attributes: string, text: string, t: Translate): string {
	const word = WORDS[text.trim().toLowerCase()] ?? "";
	const found = MARKS[word];
	if (!found) {
		return cell;
	}
	return toHtml(
		<>
			{raw(`<td${attributes}>`)}
			<span class="pc-table-mark" data-pc-tone={found.tone}>
				<Icon name={found.icon} alt={t(`table.${word}`)} />
			</span>
			{raw("</td>")}
		</>,
	).value;
}
