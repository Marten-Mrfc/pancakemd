import { type ComponentProps, type RenderContext, toHtml } from "pancakemd";
import { component } from "pancakemd/components";
import { labelText } from "./label";

const Icon = component("Icon");

/** What the reader needs before starting: ":::requires[Java 21, 200 MB of memory]", with an optional explanation inside. */
export default function Requires(props: ComponentProps, { t }: RenderContext) {
	const needs = labelText(props)
		.split(",")
		.flatMap((need) => need.trim() || []);
	return (
		<div class="pc-requires" role="note">
			<p class="pc-requires-needs">
				<Icon name="clipboard-check" />
				<strong>{t("requires")}</strong>
				<span>{needs.join(", ")}</span>
			</p>
			{toHtml(props.children).compact.trim() && <div class="pc-requires-body">{props.children}</div>}
		</div>
	);
}
