import { type ComponentProps, type Page, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml, plainText } from "./html";
import { labelHtml, labelText } from "./label";
import { parseList } from "./list";
import { uid } from "./uid";

const Icon = component("Icon");
const EXAMPLE = 'Write "- `YOUR_HOST`: Address of your server, such as `192.168.1.20`"';

interface Field {
	/** The text to replace, as it stands in the code. */
	name: string;
	nameHtml: string;
	text: string;
	example: string;
}

/** Fields whose values take the place of a text in all code on the page. Without JavaScript it is a list of what to replace. */
export default function Try(props: ComponentProps, context: RenderContext) {
	const list = parseList(props.children?.value ?? "");
	const fields = (list?.items ?? []).flatMap((item) => readField(item.html) ?? []);
	if (!list || fields.length === 0) {
		context.warn(":::try needs a list of texts to replace", EXAMPLE);
		return <div>{props.children}</div>;
	}
	if (fields.length < list.items.length) {
		context.warn("an item of :::try has no text to replace", EXAMPLE);
	}
	for (const field of fields) {
		if (!isUsed(context.page.body, field)) {
			context.warn(`"${field.name}" is in :::try, but in no code on this page`, "Write it the same way in both places");
		}
	}
	const title = labelHtml(props).value;
	const id = props.id === undefined ? uid(context, "try") : String(props.id);
	return (
		<section class="pc-tool pc-try" id={id} aria-label={labelText(props, context.t("try"))}>
			{title && <p class="pc-tool-title">{raw(title)}</p>}
			{raw(list.before)}
			<div class="pc-try-fields">
				{fields.map((field, i) => (
					<div class="pc-try-field">
						<label for={`${id}-${i}`}>{raw(field.text || field.nameHtml)}</label>
						<code class="pc-try-name">{raw(field.nameHtml)}</code>
						<input
							id={`${id}-${i}`}
							data-name={field.name}
							placeholder={field.example || field.name}
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
						/>
					</div>
				))}
			</div>
			<div class="pc-try-bar">
				<p class="pc-try-note" data-note={context.t("try.note")} />
				<button type="button" class="pc-tool-quiet pc-try-clear" hidden>
					<Icon name="rotate-ccw" /> {context.t("try.clear")}
				</button>
			</div>
			{raw(list.after)}
		</section>
	);
}

function readField(html: string): Field | undefined {
	const [first] = parseHtml(html);
	const name = first?.tag === "code" ? plainText(first.inner) : "";
	if (!first || !name) {
		return undefined;
	}
	const text = html.slice(first.outer.length).replace(/^\s*:?\s*/, "");
	const example = parseHtml(text).findLast((node) => node.tag === "code");
	return { name, nameHtml: first.inner, text, example: example ? plainText(example.inner) : "" };
}

function isUsed({ html, slots }: Page["body"], field: Field): boolean {
	return (
		[...html.matchAll(/<code[^>]*>([\s\S]*?)<\/code>/g)].some(([, code]) => code?.includes(field.nameHtml)) ||
		(slots ?? []).some(({ name, props, children }) => {
			if (name === "try") {
				return false;
			}
			return String(props.code ?? props.label ?? "").includes(field.name) || (children ? isUsed(children, field) : false);
		})
	);
}
