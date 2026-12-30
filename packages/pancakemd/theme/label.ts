import { type ComponentProps, Html, raw, toHtml } from "pancakemd";

/** The label as the reader sees it, with its formatting when the engine provides that. */
export function labelHtml(props: ComponentProps, fallback = ""): Html {
	const formatted = props.labelHtml;
	if (formatted instanceof Html) {
		return formatted;
	}
	if (typeof formatted === "string" && formatted !== "") {
		return raw(formatted);
	}
	const label = props.label ?? props.title;
	return label instanceof Html ? label : toHtml(labelText(props, fallback));
}

/** The label as plain text, for attributes. */
export function labelText(props: ComponentProps, fallback = ""): string {
	const label = props.label ?? props.title;
	const text = label instanceof Html ? plainText(label.value) : String(label ?? "");
	return label === true || text.trim() === "" ? fallback : text;
}

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };

function plainText(html: string): string {
	return html.replace(/<[^>]*>/g, "").replace(/&(?:amp|lt|gt|quot);/g, (entity) => ENTITIES[entity] ?? entity);
}
