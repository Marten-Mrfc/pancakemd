import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";

const Icon = component("Icon");

export default function Details(props: ComponentProps, { t }: RenderContext) {
	return (
		<details class="pc-details" open={props.open === true} name={props.name} id={props.id}>
			<summary>
				<Icon name="chevron-right" class="pc-chevron" />
				{props.icon && <Icon name={props.icon} />}
				<span>{labelHtml(props, t("details"))}</span>
			</summary>
			<div class="pc-details-body pc-box">{props.children}</div>
		</details>
	);
}
