import type { Child, ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { slugify } from "./html";
import { labelText } from "./label";

const Icon = component("Icon");
const FLAGS = ["required", "deprecated"];

interface Inside {
	kind: "fields" | "options";
	count: number;
	fields: Child;
}

/** One option or parameter. `Fields` makes these from a list; `<Field name="port" type="number" required>` also works by itself. */
export default function Field(props: ComponentProps, { t }: RenderContext) {
	const name = (props.name ?? labelText(props)) as Child;
	const id = props.id ?? (typeof name === "string" ? slugify(name) : undefined);
	const given = (props.marks as (Child | string)[] | undefined) ?? [];
	const marks = [...new Set([...FLAGS.filter((flag) => props[flag] && props[flag] !== "false"), ...given])];
	const inside = props.inside as Inside | undefined;
	const old = marks.includes("deprecated") ? "" : undefined;
	const code = <code>{name}</code>;
	return (
		<div class="pc-field" id={id}>
			<p class="pc-field-head">
				{id ? (
					<a class="pc-field-name" href={`#${String(id)}`} data-deprecated={old}>
						{code}
					</a>
				) : (
					<span class="pc-field-name" data-deprecated={old}>
						{code}
					</span>
				)}
				{props.type && <span class="pc-field-type">{props.type as Child}</span>}
				{marks.map((mark) => (
					<span class="pc-field-mark" data-mark={typeof mark === "string" ? mark : undefined}>
						{mark === "required" || mark === "deprecated" ? t(`field.${mark}`) : mark}
					</span>
				))}
				{props.default !== undefined && props.default !== "" && (
					<span class="pc-field-mark">
						{t("field.default")} {typeof props.default === "object" ? (props.default as Child) : <code>{String(props.default)}</code>}
					</span>
				)}
			</p>
			{props.children?.compact && <div class="pc-field-about">{props.children}</div>}
			{inside && (
				<details class="pc-field-more">
					<summary>
						<Icon name="chevron-right" class="pc-chevron" />
						{t(`field.${inside.kind}`, { count: inside.count })}
						<span class="pc-sr">: {name}</span>
					</summary>
					<div class="pc-fields-inside">{inside.fields}</div>
				</details>
			)}
		</div>
	);
}
