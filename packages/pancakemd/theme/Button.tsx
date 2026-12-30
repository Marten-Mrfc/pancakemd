import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";

const Icon = component("Icon");

/** A link that looks like a button: ":button[Get started]{href=./install.md}". */
export default function Button(props: ComponentProps, context: RenderContext) {
	const quiet = props.quiet || props.plain;
	const label = props.children?.value.trim() ? props.children : labelHtml(props);
	if (!props.href) {
		context.warn("a button has no href", "Write :button[Text]{href=./page.md}");
	}
	return (
		<a class={quiet ? "pc-button pc-button-quiet" : "pc-button"} href={props.href} download={props.download}>
			{props.icon && <Icon name={props.icon} />}
			<span>{label}</span>
		</a>
	);
}
