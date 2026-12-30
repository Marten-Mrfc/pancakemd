import { type ComponentProps, type RenderContext, type Slot, raw } from "pancakemd";
import { parseHtml } from "./html";
import { slugify } from "./html";
import { labelText } from "./label";
import { PICKER_SCRIPT } from "./picker-first-paint";
import { TABS_SCRIPT } from "./tabs-first-paint";
import { tabsId } from "./tabs-group";
import { firstOnPage } from "./uid";

/** Uses the markup of Tabs, so Tabs.client.ts gives it keyboard control, synced choices and links into closed panels. */
export default function CodeGroup(props: ComponentProps, context: RenderContext) {
	const blocks = (context.slot?.children?.slots ?? []).filter((slot) => slot.kind === "code");
	const panels = parseHtml(props.children?.compact ?? "");
	if (blocks.length === 0 || panels.length !== blocks.length) {
		context.warn("a code group may only hold code blocks", "Put fenced code blocks, and nothing else, between :::code-group and :::");
		return <div>{props.children}</div>;
	}
	const id = tabsId(context.slot as Slot, context);
	const key = props.syncKey ?? props.sync;
	const labels = blocks.map(({ props: block }) => String(block.title || block.language || block.lang || context.t("code")));
	const notes = props.notes ? (JSON.parse(String(props.notes)) as string[]) : [];
	if (props.picker) {
		const name = labelText(props, context.t("code.group"));
		return (
			<div class="pc-code-group pc-picker" data-pc-picker={key === undefined ? "" : String(key)} id={id}>
				<div class="pc-picker-bar">
					<span class="pc-picker-name">{name}</span>
					<select class="pc-picker-list" aria-label={`${name}: ${context.t("code.pick")}`} autocomplete="off">
						{labels.map((label) => (
							<option value={slugify(label)}>{label}</option>
						))}
					</select>
				</div>
				<div class="pc-panels">
					{panels.map((panel, i) => (
						<div class="pc-tab" id={`${id}-${i + 1}`} hidden={i === 0 ? undefined : "until-found"}>
							<p class="pc-tab-label">{labels[i]}</p>
							{raw(panel.outer)}
						</div>
					))}
				</div>
				<script>{raw(`${firstOnPage(context, "picker") ? PICKER_SCRIPT : ""}pcPicker(document.currentScript.parentElement)`)}</script>
			</div>
		);
	}
	return (
		<div class="pc-tabs pc-code-group" data-pc-tabs={key === undefined ? "" : String(key)} data-pc-morph={props.morph ? "" : undefined} id={id}>
			<div class="pc-tablist" role="tablist" aria-label={labelText(props, context.t("code.group"))}>
				{labels.map((label, i) => (
					<button
						type="button"
						role="tab"
						id={`${id}-tab-${i + 1}`}
						aria-controls={`${id}-${i + 1}`}
						aria-selected={i === 0 ? "true" : "false"}
						tabindex={i === 0 ? "0" : "-1"}
						data-value={slugify(label)}
					>
						{label}
					</button>
				))}
			</div>
			<div class="pc-panels">
				{panels.map((panel, i) => (
					<div
						class="pc-tab"
						role="tabpanel"
						id={`${id}-${i + 1}`}
						aria-labelledby={`${id}-tab-${i + 1}`}
						tabindex={i === 0 ? "0" : undefined}
						hidden={i === 0 ? undefined : "until-found"}
					>
						<p class="pc-tab-label">{labels[i]}</p>
						{raw(panel.outer)}
						{notes[i] && <p class="pc-code-note">{notes[i]}</p>}
					</div>
				))}
			</div>
			{key !== undefined && (
				<script>{raw(`${firstOnPage(context, "tabs") ? TABS_SCRIPT : ""}pcTabs(document.currentScript.parentElement)`)}</script>
			)}
		</div>
	);
}
