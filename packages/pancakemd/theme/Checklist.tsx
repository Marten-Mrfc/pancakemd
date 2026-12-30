import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { parseList } from "./list";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";

const BOX = /<input type="checkbox" disabled( checked)?[^>]*>/g;

/** Turns "- [ ]" items into boxes the reader can tick. Their choices stay on their own machine. */
export default function Checklist(props: ComponentProps, context: RenderContext) {
	const html = props.children?.value ?? "";
	const total = html.match(BOX)?.length ?? 0;
	if (total === 0 || !parseList(html)) {
		context.warn("a :::checklist has no boxes", "Write the items as - [ ] text");
		return <div>{props.children}</div>;
	}
	const { t } = context;
	const id = String(props.id ?? uid(context, "checklist"));
	const done = html.match(/<input type="checkbox" disabled checked/g)?.length ?? 0;
	return (
		<div class="pc-tool pc-checklist" id={id} role="group" aria-label={labelText(props, t("checklist"))} style={`--done: ${done / total}`}>
			<div class="pc-checklist-head">
				<p class="pc-tool-title">{labelHtml(props, t("checklist"))}</p>
				<span class="pc-checklist-count" data-done>
					{t("checklist.count", { number: done, total })}
				</span>
				<button type="button" class="pc-tool-quiet" data-reset hidden={done === 0}>
					{t("checklist.clear")}
				</button>
			</div>
			<div class="pc-checklist-bar" />
			{raw(boxes(html))}
		</div>
	);
}

/** Each box gets a label around its text, so a click on the text ticks it as well. */
function boxes(html: string): string {
	return html.replace(
		/<input type="checkbox" disabled( checked)?[^>]*>\s*([\s\S]*?)(?=<\/p>|<\/li>|\n<ul|<ul|\n<ol|<ol|<div|<figure)/g,
		(_match, checked: string | undefined, text: string) =>
			/<(?:a|button)\b/.test(text)
				? `<input type="checkbox"${checked ?? ""} aria-label="${text.replace(/<[^>]*>/g, "").replaceAll('"', "&quot;")}">${text}`
				: `<label><input type="checkbox"${checked ?? ""}> <span>${text}</span></label>`,
	);
}
