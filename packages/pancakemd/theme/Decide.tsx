import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { type Condition, conditionsOf } from "./decide-table";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";

/** A table of conditions with the advice in the last column. The reader answers above it, and the rows that fit light up. */
export default function Decide(props: ComponentProps, context: RenderContext) {
	const { t, warn } = context;
	const html = props.children?.value ?? "";
	const table = conditionsOf(html);
	if (!table) {
		warn("a :::decide block needs a table with a condition and an advice", "Make a column per condition, and put the advice in the last one");
		return <div>{props.children}</div>;
	}
	const id = uid(context, "decide");
	return (
		<div class="pc-tool pc-decide" role="group" aria-label={labelText(props, t("decide"))}>
			{labelText(props) && <p class="pc-tool-title">{labelHtml(props)}</p>}
			<div class="pc-decide-questions">
				{table.conditions.map((condition, i) => (
					<Question condition={condition} index={i} name={`${id}-${i + 1}`} />
				))}
				<p class="pc-decide-result">
					<span role="status" />
					<button type="button" class="pc-tool-quiet" hidden>
						{t("decide.clear")}
					</button>
				</p>
			</div>
			{raw(table.html)}
		</div>
	);
}

function Question({ condition, index, name }: { condition: Condition; index: number; name: string }) {
	return (
		<fieldset class="pc-choose" data-column={index}>
			<legend>{raw(condition.title)}</legend>
			<div class="pc-choose-options">
				{condition.options.map((option) => (
					<label>
						<input type="radio" name={name} value={option.key} />
						<span>{option.text}</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
