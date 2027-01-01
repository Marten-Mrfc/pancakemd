import { behavior, t } from "pancakemd/client";

/** A message that somebody pasted has other names in it than ours. This much of our words has to be there. */
const ENOUGH = 0.6;

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Uses .pc-errors with an input, .pc-errors-group and details.pc-error[data-code]. */
export default behavior(".pc-errors", (root, { signal }) => {
	const input = root.querySelector("input");
	const count = root.querySelector(".pc-errors-count");
	const groups = [...root.querySelectorAll<HTMLElement>(".pc-errors-group")];
	const problems = [...root.querySelectorAll<HTMLDetailsElement>(".pc-error")].map((element) => ({
		element,
		code: element.dataset.code?.toLowerCase() ?? "",
		title: wordsOf(element.querySelector("summary")?.textContent ?? ""),
		text: element.textContent?.toLowerCase() ?? "",
	}));

	/** Codes that are in the text come first, then all words of it, then a message that is almost one of ours. */
	const found = (typed: string) => {
		const words = wordsOf(typed);
		const pasted = new Set(words);
		const tests = [
			({ code }: (typeof problems)[number]) => wordsOf(code).every((part) => pasted.has(part)),
			({ text }: (typeof problems)[number]) => words.every((word) => text.includes(word)),
			({ title }: (typeof problems)[number]) => title.filter((word) => pasted.has(word)).length >= Math.max(2, title.length * ENOUGH),
		];
		return tests.map((test) => problems.filter(test)).find((list) => list.length > 0) ?? [];
	};

	const filter = () => {
		if (!input || !count) {
			return;
		}
		const typed = input.value.trim();
		const shown = new Set(typed ? found(typed) : problems);
		for (const problem of problems) {
			problem.element.hidden = !shown.has(problem);
		}
		for (const group of groups) {
			group.hidden = [...group.querySelectorAll<HTMLElement>(".pc-error")].every(({ hidden }) => hidden);
		}
		const [only] = shown;
		if (typed && only && shown.size === 1) {
			only.element.open = true;
		}
		count.textContent = shown.size === 0 ? t("errors.none", { text: typed.length > 40 ? `${typed.slice(0, 40)}…` : typed }) : t("errors.count", { count: shown.size });
	};
	input?.addEventListener("input", filter, { signal });
	input?.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape" && input.value) {
				event.preventDefault();
				input.value = "";
				filter();
			}
		},
		{ signal },
	);
	filter();

	// The address has the code as the app writes it, in small letters or capitals.
	const reveal = () => {
		const code = decodeURIComponent(location.hash.slice(1)).toLowerCase();
		const target = code && problems.find(({ element, code: own }) => own === code || element.querySelector("summary [id]:not(.pc-error-place)")?.id === code)?.element;
		if (target) {
			if (target.hidden && input) {
				input.value = "";
				filter();
			}
			target.open = true;
			target.scrollIntoView();
		}
	};
	addEventListener("hashchange", reveal, { signal });
	reveal();
});
