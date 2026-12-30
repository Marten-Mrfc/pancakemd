import { type ComponentProps, type RenderContext, type Slot, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { slugify } from "./html";
import { labelText } from "./label";
import { TABS_SCRIPT } from "./tabs-first-paint";
import { isTab, tabsId } from "./tabs-group";
import { firstOnPage } from "./uid";

const Icon = component("Icon");

export default function Tabs(props: ComponentProps, context: RenderContext) {
	const tabs = (context.slot?.children?.slots ?? []).filter(isTab);
	if (tabs.length === 0) {
		context.warn("a Tabs has no Tab inside", 'Write <Tab label="Name">…</Tab> for each one');
		return <div>{props.children}</div>;
	}
	const id = tabsId(context.slot as Slot, context);
	const key = props.syncKey ?? props.sync;
	return (
		<div class="pc-tabs" data-pc-tabs={key === undefined ? "" : String(key)} id={id}>
			<div class="pc-tablist" role="tablist" aria-label={labelText(props, context.t("tabs"))}>
				{tabs.map((tab, i) => {
					const label = labelText(tab.props, context.t("tab", { number: i + 1 }));
					return (
						<button
							type="button"
							role="tab"
							id={`${id}-tab-${i + 1}`}
							aria-controls={`${id}-${i + 1}`}
							aria-selected={i === 0 ? "true" : "false"}
							tabindex={i === 0 ? "0" : "-1"}
							data-value={slugify(label)}
						>
							{tab.props.icon && <Icon name={tab.props.icon} />}
							{label}
						</button>
					);
				})}
			</div>
			<div class="pc-panels">{props.children}</div>
			{key !== undefined && (
				<script>{raw(`${firstOnPage(context, "tabs") ? TABS_SCRIPT : ""}pcTabs(document.currentScript.parentElement)`)}</script>
			)}
		</div>
	);
}
