import type { ComponentProps, RenderContext, Slot } from "pancakemd";
import { labelText } from "./label";
import { isTab, tabsId } from "./tabs-group";

export default function Tab(props: ComponentProps, context: RenderContext) {
	const { parent, slot } = context;
	const index = (parent?.children?.slots ?? []).filter(isTab).indexOf(slot as Slot);
	if (!parent || index < 0) {
		context.warn("a Tab stands outside Tabs", "Put it directly inside <Tabs>");
		return <div>{props.children}</div>;
	}
	const id = tabsId(parent, context);
	const number = index + 1;
	return (
		<div
			class="pc-tab"
			role="tabpanel"
			id={`${id}-${number}`}
			aria-labelledby={`${id}-tab-${number}`}
			tabindex={index === 0 ? "0" : undefined}
			hidden={index === 0 ? undefined : "until-found"}
		>
			<p class="pc-tab-label">{labelText(props, context.t("tab", { number }))}</p>
			{props.children}
		</div>
	);
}
