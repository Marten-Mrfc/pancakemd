import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { slugify } from "./html";
import { ONLY_SCRIPT } from "./only-first-paint";
import { firstOnPage } from "./uid";

/** Text for some readers: ":::only{os=windows}" shows while Windows is the choice for "os", in tabs or a ::choose. */
export default function Only(props: ComponentProps, context: RenderContext) {
	const { children, label, labelHtml: _formatted, ...rest } = props;
	const [key, value] = Object.entries(rest)[0] ?? [];
	if (!key || value === undefined || value === true) {
		context.warn("an :::only block does not say for whom", "Write :::only{os=windows}");
		return <div>{children}</div>;
	}
	const values = String(value)
		.split(",")
		.map((name) => nameOf(name.trim(), key, context));
	return (
		<div class="pc-only" data-pc-only={key} data-values={values.map(slugify).join(" ")}>
			<p class="pc-only-label">{label ? String(label) : context.t("only", { names: new Intl.ListFormat(context.site.language.code).format(values) })}</p>
			{children}
			<script>{raw(`${firstOnPage(context, "only") ? ONLY_SCRIPT : ""}pcOnly(document.currentScript.parentElement)`)}</script>
		</div>
	);
}

/** The name as the switch on this page writes it, so "windows" reads as "Windows". */
function nameOf(value: string, key: string, context: RenderContext): string {
	const options = (context.page.body.slots ?? []).find((slot) => /^choose$/i.test(slot.name) && slot.props[key])?.props[key];
	const names = String(options ?? "").split(",");
	return names.map((name) => name.trim()).find((name) => slugify(name) === slugify(value)) ?? value;
}
