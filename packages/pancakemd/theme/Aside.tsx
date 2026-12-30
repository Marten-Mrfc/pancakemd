import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { ASIDES } from "./asides";
import { labelHtml } from "./label";
import { toneOf } from "./tones";
import { uid } from "./uid";

const Icon = component("Icon");

const OUTLINE_LAST = new Set(["inbox", "octagon-alert"]);
const LAST_PATH = /^(<svg[^>]*>)(.*)(<path [^>]*\/>)<\/svg>$/;

export default function Aside(props: ComponentProps, context: RenderContext) {
	const variant = String(props.variant ?? props.type ?? context.slot?.name ?? "note").toLowerCase();
	const kind = ASIDES[variant] ?? { tone: "note", icon: "inbox" };
	const title = labelHtml(props, context.t(`aside.${ASIDES[variant] ? variant : "note"}`));
	const body = props.children?.compact.trim() ?? "";
	const shared = {
		class: `pc-aside pc-aside-${variant}`,
		"data-pc-tone": props.tone ? toneOf(props.tone, context) : kind.tone,
		id: props.id,
	};
	const name = props.icon ?? kind.icon;
	const drawing = <Icon name={name} />;
	const icon = props.icon === false || props.icon === "false" ? null : (
		<span class="pc-aside-icon" data-icon={props.icon ? undefined : kind.icon}>
			{OUTLINE_LAST.has(String(name)) && !props.icon ? raw(drawing.value.replace(LAST_PATH, "$1$3$2</svg>")) : drawing}
		</span>
	);
	if (props.collapsible || props.open) {
		return (
			<details {...shared} open={props.open === true}>
				<summary class="pc-aside-title">
					{icon}
					<span>{title}</span>
					<Icon name="chevron-right" class="pc-chevron" />
				</summary>
				<div class="pc-aside-body pc-box">{raw(body)}</div>
			</details>
		);
	}
	const id = uid(context, "aside");
	return (
		<div {...shared} role="note" aria-labelledby={id}>
			<p class="pc-aside-title" id={id}>
				{icon}
				<span>{title}</span>
			</p>
			{body && <div class="pc-aside-body pc-box">{raw(body)}</div>}
		</div>
	);
}
