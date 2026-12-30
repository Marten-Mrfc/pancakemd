import type { ComponentProps, RenderContext, Slot } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml } from "./html";
import { labelHtml } from "./label";
import { uid } from "./uid";

const Icon = component("Icon");
const VARIANTS: Record<string, { icon: string; tone: string }> = {
	warning: { icon: "triangle-alert", tone: "warning" },
	danger: { icon: "octagon-alert", tone: "danger" },
	info: { icon: "info", tone: "info" },
	neutral: { icon: "eye-off", tone: "note" },
};
const SLOT = "\u{1}";

export default function Spoiler(props: ComponentProps, context: RenderContext) {
	const { icon, tone } = variantOf(props.variant, context);
	const id = props.id === undefined ? uid(context, "spoiler") : String(props.id);
	const { blocks, size } = measure(context.slot, context.t);
	if (blocks === 0) {
		context.warn(":::spoiler has nothing to hide", "Put the hidden text between :::spoiler and :::");
	}
	return (
		<details class={`pc-spoiler pc-spoiler-${tone}`} id={id} open={props.open === true}>
			<summary class="pc-spoiler-gate">
				<Icon name={icon} class="pc-spoiler-icon" />
				<span class="pc-spoiler-title">{labelHtml(props, context.t("spoiler"))}</span>
				{props.reason && <span class="pc-spoiler-reason">{String(props.reason)}</span>}
				{blocks > 1 && <span class="pc-spoiler-size">{size}</span>}
				<span class="pc-spoiler-button pc-spoiler-show">{String(props.button ?? context.t("spoiler.show"))}</span>
				<span class="pc-spoiler-button pc-spoiler-hide">{String(props.hide ?? context.t("spoiler.hide"))}</span>
			</summary>
			<div class="pc-spoiler-body">{props.children}</div>
		</details>
	);
}

function variantOf(value: unknown, context: RenderContext) {
	const name = value === undefined ? "neutral" : String(value);
	const found = VARIANTS[name];
	if (!found) {
		context.warn(`unknown spoiler variant "${name}"`, `Use one of ${Object.keys(VARIANTS).join(", ")}`);
	}
	return found ?? { icon: "eye-off", tone: "note" };
}

/** "3 blocks, including 1 code block", so the reader knows what they are asking for. */
function measure(slot: Slot | undefined, t: RenderContext["t"]): { blocks: number; size: string } {
	const slots = slot?.children?.slots ?? [];
	let index = 0;
	let blocks = 0;
	let code = 0;
	for (const node of parseHtml(slot?.children?.html ?? "")) {
		const inside = node.outer.split(SLOT).length - 1;
		const here = slots.slice(index, index + inside);
		index += inside;
		blocks += node.tag ? 1 : Math.max(1, inside);
		code += node.tag ? 0 : here.filter((child) => child.kind === "code").length;
	}
	const all = t("spoiler.blocks", { count: blocks });
	const codeBlocks = t("spoiler.code", { count: code });
	if (code === 0) {
		return { blocks, size: all };
	}
	return { blocks, size: code === blocks ? codeBlocks : t("spoiler.both", { blocks: all, code: codeBlocks }) };
}
