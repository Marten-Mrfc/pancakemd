import { behavior, t } from "pancakemd/client";
import { glide } from "./glide";

/** Column titles of a sortable table become buttons: up, down, and back to the order of the page. */
export default behavior("[data-pc-sortable]", (root, { signal, reducedMotion }) => {
	const body = root.querySelector("tbody");
	const heads = [...root.querySelectorAll<HTMLTableCellElement>("thead th")];
	if (!body) {
		return;
	}
	const original = [...body.rows];
	for (const head of heads) {
		const column = head.cellIndex;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "pc-table-sort";
		if (head.querySelector("a, button")) {
			button.setAttribute("aria-label", t("table.sort", { column: head.textContent?.trim() ?? "" }));
		} else {
			button.append(...head.childNodes);
		}
		head.append(button);
		button.addEventListener(
			"click",
			() => {
				const now = head.getAttribute("aria-sort");
				const next = now === "ascending" ? "descending" : now === "descending" ? undefined : "ascending";
				for (const other of heads) {
					other.removeAttribute("aria-sort");
				}
				const rows = [...original];
				if (next) {
					head.setAttribute("aria-sort", next);
					rows.sort((a, b) => compare(textOf(a, column), textOf(b, column)));
				}
				if (next === "descending") {
					rows.reverse();
				}
				glide(original, reducedMotion(), () => body.append(...rows));
			},
			{ signal },
		);
	}
});

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function textOf(row: HTMLTableRowElement, column: number): string {
	const cell = row.cells[column];
	return cell?.querySelector("svg")?.getAttribute("aria-label") ?? cell?.textContent?.trim() ?? "";
}

/** Numbers such as "1,204" and "-15 %" by value, everything else by name. */
export function compare(a: string, b: string): number {
	const x = numberIn(a);
	const y = numberIn(b);
	return x !== undefined && y !== undefined ? x - y : collator.compare(a, b);
}

function numberIn(text: string): number | undefined {
	const match = /^[^\d-]{0,2}(-?\d[\d,]*(?:\.\d+)?)\s*(?:%|[a-z]{1,3})?$/i.exec(text);
	return match?.[1] ? Number(match[1].replaceAll(",", "")) : undefined;
}
