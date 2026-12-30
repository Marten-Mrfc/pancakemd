import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml, labelText } from "./label";
import { toneOf } from "./tones";

const Icon = component("Icon");

/** Only what a reader has to act on gets a colour by itself. */
const TONES: Record<string, string> = {
	deprecated: "warning",
	legacy: "warning",
	security: "warning",
	breaking: "danger",
	yanked: "warning",
	removed: "danger",
};

export default function Badge(props: ComponentProps, context: RenderContext) {
	const text = labelText(props);
	const tone = props.tone ? toneOf(props.tone, context) : TONES[text.toLowerCase()];
	return (
		<span class="pc-badge" data-pc-tone={tone} data-plain={props.plain ? "" : undefined}>
			{props.icon && <Icon name={props.icon} />}
			{props.children?.value ? props.children : labelHtml(props)}
		</span>
	);
}
