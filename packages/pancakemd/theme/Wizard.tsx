import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";
import { type WizardStep, wizardTree } from "./wizard-tree";

const Icon = component("Icon");

export default function Wizard(props: ComponentProps, context: RenderContext) {
	const title = labelHtml(props).value;
	const tree = wizardTree(props.children?.value ?? "", title, context.warn);
	const first = tree?.steps[0];
	if (!tree || !first) {
		context.warn(":::wizard needs a nested list", "See the Wizard page of the docs for an example");
		return <div class="pc-wizard-plain">{props.children}</div>;
	}
	const id = props.id === undefined ? uid(context, "wizard") : String(props.id);
	const titled = title !== "" && first.question !== title;
	return (
		<section class="pc-tool pc-wizard" id={id} aria-label={labelText(props, context.t("wizard"))} data-persist={props.persist === true}>
			<noscript>
				{title && <p class="pc-tool-title">{raw(title)}</p>}
				{props.children}
			</noscript>
			<div class="pc-wizard-box">
				{titled && <p class="pc-tool-title">{raw(title)}</p>}
				{raw(tree.before)}
				<div class="pc-wizard-status">
					<span class="pc-wizard-progress" />
					<ol class="pc-wizard-trail" aria-label={context.t("wizard.trail")} />
				</div>
				<div class="pc-wizard-stage">{tree.steps.map((step, i) => renderStep(step, `${id}-${i}`, titled, context.t))}</div>
				<div class="pc-wizard-actions">
					<button type="button" class="pc-tool-quiet pc-wizard-back" disabled>
						<Icon name="arrow-left" /> {context.t("wizard.back")}
					</button>
					<button type="button" class="pc-tool-quiet pc-wizard-copy" hidden>
						<Icon name="link" /> <span>{context.t("wizard.link")}</span>
					</button>
					<button type="button" class="pc-tool-quiet pc-wizard-restart" disabled>
						<Icon name="rotate-ccw" /> {context.t("wizard.restart")}
					</button>
				</div>
				{raw(tree.after)}
			</div>
		</section>
	);
}

function renderStep(step: WizardStep, id: string, titled: boolean, t: RenderContext["t"]) {
	const isResult = step.answers.length === 0;
	return (
		<div
			class={isResult ? "pc-wizard-step pc-wizard-result" : "pc-wizard-step"}
			role="group"
			tabindex="-1"
			aria-labelledby={isResult ? undefined : id}
			aria-label={isResult ? t("wizard.result") : undefined}
			aria-describedby={isResult ? id : undefined}
			data-path={step.path}
			data-progress={progress(step, t)}
			data-trail={step.trail.join(" › ")}
			data-state={step.path === "" ? "current" : "next"}
		>
			{isResult ? (
				<>
					<Icon name="circle-check" class="pc-wizard-check" />
					<div class="pc-wizard-advice pc-box" id={id}>{step.result ? raw(step.result) : <p>{t("wizard.empty")}</p>}</div>
				</>
			) : (
				<>
					<div class={titled ? "pc-wizard-question" : "pc-tool-title pc-wizard-question"} id={id}>
						{raw(step.question)}
					</div>
					<div class="pc-wizard-answers">
						{step.answers.map((answer) => (
							<button type="button" class="pc-tool-row pc-wizard-answer" data-to={answer.path}>
								<span>{raw(answer.html)}</span>
								<Icon name="arrow-right" />
							</button>
						))}
					</div>
				</>
			)}
		</div>
	);
}

function progress(step: WizardStep, t: RenderContext["t"]): string {
	if (step.answers.length === 0) {
		return t("wizard.result");
	}
	const [min, max] = step.total;
	if (max === 1) {
		return t("wizard.one");
	}
	return t(min === max ? "wizard.progress" : "wizard.progress.about", { number: step.trail.length + 1, total: max });
}
