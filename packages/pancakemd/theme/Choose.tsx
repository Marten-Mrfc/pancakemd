import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { slugify } from "./html";
import { labelText } from "./label";
import { CHOOSE_SCRIPT } from "./choose-first-paint";
import { firstOnPage, uid } from "./uid";

/** A switch for the whole page: "::choose[Your system]{os="Windows, macOS, Linux"}". Tabs and :::only follow it. */
export default function Choose(props: ComponentProps, context: RenderContext) {
	const { children: _children, label: _label, labelHtml: _formatted, ...rest } = props;
	const [key, value] = Object.entries(rest)[0] ?? [];
	const options = String(value ?? "")
		.split(",")
		.flatMap((name) => name.trim() || []);
	if (!key || options.length < 2) {
		context.warn("a ::choose needs a key and its options", 'Write ::choose{os="Windows, macOS, Linux"}');
		return null;
	}
	const name = uid(context, "choose");
	return (
		<fieldset class="pc-choose" data-pc-choose={key}>
			<legend>{labelText(props, context.t("choose"))}</legend>
			<div class="pc-choose-options">
				{options.map((option) => (
					<label>
						<input type="radio" name={name} value={slugify(option)} />
						<span>{option}</span>
					</label>
				))}
			</div>
			<script>{raw(`${firstOnPage(context, "choose") ? CHOOSE_SCRIPT : ""}pcChoose(document.currentScript.parentElement)`)}</script>
		</fieldset>
	);
}
