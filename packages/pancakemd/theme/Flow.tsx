import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { type FlowState, flowStates } from "./flow-states";
import { plainText, slugify } from "./html";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";

const Icon = component("Icon");

/** Without JavaScript all states are readable below each other, and the moves are links between them. */
export default function Flow(props: ComponentProps, context: RenderContext) {
	const flow = flowStates(props.children?.value ?? "", context.warn);
	if (!flow || flow.states.length === 0) {
		context.warn(":::flow needs a list of states", 'Write "- **Off**: the lamp is dark" with "Press the button → On" nested below it');
		return <div>{props.children}</div>;
	}
	const { states } = flow;
	const id = props.id === undefined ? uid(context, "flow") : String(props.id);
	const start = states.find((state) => state.id === slugify(String(props.start ?? ""))) ?? (states[0] as FlowState);
	if (props.start !== undefined && start.id !== slugify(String(props.start))) {
		context.warn(`the flow starts at "${props.start}", which is not one of its states`, `Use one of ${states.map((state) => plainText(state.name)).join(", ")}`);
	}
	const title = labelHtml(props).value;
	return (
		<section class="pc-tool pc-flow" id={id} aria-label={labelText(props, context.t("flow"))}>
			{title && <p class="pc-tool-title">{raw(title)}</p>}
			{raw(flow.before)}
			<div class="pc-flow-top">
				<ul class="pc-flow-map">
					{states.map((state) => (
						<li>
							<a class="pc-flow-stop" href={`#${id}=${state.id}`} aria-current={state === start ? "true" : undefined}>
								{raw(state.name.replace(/<\/?a\b[^>]*>/g, ""))}
							</a>
						</li>
					))}
				</ul>
				<button type="button" class="pc-tool-quiet pc-flow-restart" hidden>
					<Icon name="rotate-ccw" /> {context.t("flow.restart")}
				</button>
			</div>
			<div class="pc-flow-stage">
				{states.map((state) => (
					<State state={state} id={id} isCurrent={state === start} />
				))}
			</div>
			{raw(flow.after)}
		</section>
	);
}

function State({ state, id, isCurrent }: { state: FlowState; id: string; isCurrent: boolean }) {
	return (
		<div class="pc-flow-state" id={`${id}=${state.id}`} role="group" tabindex="-1" aria-label={plainText(state.name)} data-current={isCurrent}>
			<p class="pc-flow-name">{raw(state.name)}</p>
			{state.text && <div class="pc-flow-text pc-box">{raw(state.text)}</div>}
			{state.facts.length > 0 && (
				<dl class="pc-flow-facts">
					{state.facts.map((fact) => (
						<div>
							<dt>{raw(fact.name)}</dt>
							<dd data-fact={plainText(fact.name)}>{raw(fact.value)}</dd>
						</div>
					))}
				</dl>
			)}
			{state.notes.length > 0 && (
				<ul class="pc-flow-notes">
					{state.notes.map((note) => (
						<li>{raw(note)}</li>
					))}
				</ul>
			)}
			{state.moves.length > 0 && (
				<div class="pc-flow-moves">
					{state.moves.map((move) => (
						<a class="pc-tool-row pc-flow-move" href={`#${id}=${move.to}`}>
							{move.html && (
								<span>
									{raw(move.html)}
									<span class="pc-sr">, </span>
								</span>
							)}
							<Icon name="arrow-right" />
							<span class="pc-flow-goal">{raw(move.target)}</span>
						</a>
					))}
				</div>
			)}
		</div>
	);
}
