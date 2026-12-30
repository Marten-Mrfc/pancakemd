import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml, plainText } from "./html";
import { labelHtml } from "./label";
import { type ListItem, parseList } from "./list";
import { uid } from "./uid";

const Icon = component("Icon");
const EXAMPLE = 'Write "- [ ] Wrong answer" and "- [x] Right answer"';

interface Choice {
	html: string;
	why: string;
	isRight: boolean;
}

/** The answer is in a <details>, so it can be read without JavaScript and without trying. */
export default function Quiz(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const list = parseList(props.children?.value ?? "");
	if (!list?.items.some((item) => item.checked !== undefined)) {
		context.warn(":::quiz needs a list of answers", EXAMPLE);
		return <div>{props.children}</div>;
	}
	const question = labelHtml(props).value;
	if (!question && !plainText(list.before)) {
		context.warn("a quiz has no question", "Write it behind the name, such as :::quiz[What does it do?]");
	}
	const choices = list.items.map(readChoice);
	const right = choices.filter((choice) => choice.isRight).length;
	if (right === 0) {
		context.warn(`the quiz "${plainText(question || list.before)}" has no right answer`, EXAMPLE);
	}
	const id = props.id === undefined ? uid(context, "quiz") : String(props.id);
	const hasMany = right > 1;
	return (
		<form class="pc-tool pc-quiz" id={id}>
			<fieldset>
				<legend class="pc-tool-title">{question ? raw(question) : t("quiz")}</legend>
				{raw(list.before)}
				{hasMany && <p class="pc-quiz-hint">{t("quiz.many")}</p>}
				{choices.map((choice) => (
					<div class="pc-quiz-choice" data-right={choice.isRight}>
						<label class="pc-tool-row">
							<input type={hasMany ? "checkbox" : "radio"} name={id} />
							<span class="pc-quiz-text">{raw(choice.html.replace(/<\/?a\b[^>]*>/g, ""))}</span>
							<Icon name={choice.isRight ? "check" : "x"} class="pc-quiz-mark" alt={t(choice.isRight ? "quiz.right" : "quiz.wrong")} />
						</label>
					</div>
				))}
			</fieldset>
			<div class="pc-quiz-bar">
				<button type="submit" class="pc-button pc-quiz-check">
					{t("quiz.check")}
				</button>
				<p class="pc-quiz-result" role="status" />
			</div>
			<details class="pc-quiz-answer pc-more">
				<summary>
					<Icon name="chevron-right" class="pc-chevron" />
					{t("quiz.answer")}
				</summary>
				<ul class="pc-quiz-reasons">
					{choices.map((choice) => (
						<li data-right={choice.isRight}>
							<Icon name={choice.isRight ? "check" : "x"} alt={t(choice.isRight ? "quiz.right" : "quiz.wrong")} />
							<div>
								{raw(choice.html)}
								{choice.why && <div class="pc-quiz-why pc-box">{raw(choice.why)}</div>}
							</div>
						</li>
					))}
				</ul>
				{raw(list.after)}
			</details>
		</form>
	);
}

/** What is nested below an answer, or in its later paragraphs, explains it. */
function readChoice({ html, items, checked }: ListItem): Choice {
	const [first] = parseHtml(html);
	const isLoose = first?.tag === "p";
	const later = isLoose ? html.slice(first.start + first.outer.length).trim() : "";
	const reasons = items.map((item) => item.html);
	const nested = reasons.length > 1 ? `<ul>${reasons.map((reason) => `<li>${reason}</li>`).join("")}</ul>` : (reasons[0] ?? "");
	return { html: isLoose ? first.inner : html, why: later + nested, isRight: checked === true };
}
