import { behavior, t } from "pancakemd/client";
import { rowFits } from "./decide-table";

/** Lights up the rows that fit the answers, and dims the answers that no row is left for. */
export default behavior(".pc-decide", (root, { signal }) => {
	const questions = [...root.querySelectorAll<HTMLElement>("[data-column]")];
	const rows = [...root.querySelectorAll<HTMLTableRowElement>("tr[data-fits]")];
	const status = root.querySelector<HTMLElement>('[role="status"]');
	const clear = root.querySelector<HTMLButtonElement>(".pc-decide-result button");
	const inputs = [...root.querySelectorAll<HTMLInputElement>(".pc-decide-questions input")];

	const matches = (answers: (string | undefined)[]) => rows.filter((row) => rowFits(row.dataset.fits ?? "", answers));
	const update = () => {
		const answers = questions.map((question) => question.querySelector<HTMLInputElement>("input:checked")?.value);
		const answered = answers.some((answer) => answer !== undefined);
		const fitting = matches(answers);
		for (const row of rows) {
			row.toggleAttribute("data-out", !fitting.includes(row));
			row.toggleAttribute("data-match", answered && fitting.length === 1 && fitting[0] === row);
		}
		questions.forEach((question, column) => {
			for (const input of question.querySelectorAll("input")) {
				const left = matches(answers.map((answer, i) => (i === column ? input.value : answer)));
				input.closest("label")?.toggleAttribute("data-out", left.length === 0);
			}
		});
		if (clear) {
			clear.hidden = !answered;
		}
		if (status) {
			status.textContent = answered ? summary(fitting) : "";
		}
	};
	const summary = (fitting: HTMLTableRowElement[]) => {
		const [only] = fitting;
		if (!only) {
			return t("decide.none");
		}
		if (fitting.length > 1) {
			return t("decide.left", { number: fitting.length, total: rows.length });
		}
		return t("decide.result", { advice: only.cells[only.cells.length - 1]?.textContent?.trim() ?? "" });
	};

	root.addEventListener("change", update, { signal });
	clear?.addEventListener(
		"click",
		() => {
			for (const input of inputs) {
				input.checked = false;
			}
			update();
			inputs[0]?.focus();
		},
		{ signal },
	);
	update();
});
