import { behavior, t } from "pancakemd/client";
import { motion } from "./client-tools";

/** Uses form.pc-quiz, .pc-quiz-choice[data-right] with an input, and one .pc-quiz-reasons item per choice. */
export default behavior<HTMLFormElement>(".pc-quiz", (form, { signal, reducedMotion }) => {
	const choices = [...form.querySelectorAll<HTMLElement>(".pc-quiz-choice")];
	const reasons = [...form.querySelectorAll<HTMLElement>(".pc-quiz-reasons > li")];
	const result = form.querySelector<HTMLElement>(".pc-quiz-result");
	const isChosen = (choice: HTMLElement) => choice.querySelector("input")?.checked === true;
	const isRight = (choice: HTMLElement) => choice.dataset.right !== undefined;

	const reset = () => {
		form.removeAttribute("data-result");
		for (const choice of choices) {
			choice.removeAttribute("data-shown");
			choice.querySelector(".pc-quiz-why")?.remove();
		}
		result?.replaceChildren();
	};

	form.addEventListener("change", reset, { signal });
	form.addEventListener(
		"submit",
		(event) => {
			event.preventDefault();
			reset();
			const chosen = choices.filter(isChosen);
			if (!result || chosen.length === 0) {
				result?.append(t("quiz.none"));
				return;
			}
			const mistakes = chosen.filter((choice) => !isRight(choice));
			const missing = choices.filter((choice) => isRight(choice) && !isChosen(choice));
			const isDone = mistakes.length === 0 && missing.length === 0;
			for (const choice of chosen) {
				choice.setAttribute("data-shown", "");
				const why = reasons[choices.indexOf(choice)]?.querySelector(".pc-quiz-why")?.cloneNode(true);
				if (why) {
					choice.append(why);
				}
			}
			form.dataset.result = isDone ? "right" : "wrong";
			result.append(isDone ? t("quiz.done") : mistakes.length > 0 ? t("quiz.retry") : t("quiz.missing", { count: missing.length }));
			if (reducedMotion()) {
				return;
			}
			for (const choice of chosen) {
				const frames = isRight(choice) ? { scale: ["1", "1.015", "1"] } : { translate: ["0", "-5px", "4px", "-2px", "0"] };
				choice.animate(frames, motion(choice, "slow", "ease-out"));
			}
		},
		{ signal },
	);
});
