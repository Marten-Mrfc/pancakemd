import { type Child, type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { type FieldInfo, parseFields } from "./field-list";
import { labelHtml, labelText } from "./label";

const Field = component("Field");

/** Options, parameters or properties: "- `port` number, default `8080`: Port to listen on". Lists inside an item are the fields in it. */
export default function Fields(props: ComponentProps, { warn }: RenderContext) {
	const html = props.children?.compact ?? "";
	const list = html.includes('class="pc-field"') ? undefined : parseFields(html);
	if (!list && !html.includes('class="pc-field"')) {
		warn("a :::fields block has no list of fields inside", "Write one per line, such as - `port` number, default `8080`: Port to listen on.");
	}
	return (
		<div class="pc-fields" id={props.id}>
			{labelText(props) && <p class="pc-fields-title">{labelHtml(props)}</p>}
			{list ? [raw(list.before), level(list.items), raw(list.after)] : props.children}
		</div>
	);
}

function level(items: FieldInfo[]): Child {
	return items.map((item) => {
		const kind = item.items.every(({ marks }) => marks.includes("option")) ? "options" : "fields";
		return (
			<Field
				id={item.id}
				name={raw(item.name)}
				type={item.type && raw(item.type)}
				default={item.default && inCode(item.default)}
				marks={item.marks.filter((mark) => mark !== "option").map((mark) => (/^\w+$/.test(mark) ? mark : raw(mark)))}
				inside={item.items.length > 0 ? { kind, count: item.items.length, fields: level(item.items) } : undefined}
			>
				{raw(item.about)}
			</Field>
		);
	});
}

function inCode(html: string): Child {
	return html.includes("<code>") ? raw(html) : <code>{raw(html)}</code>;
}
