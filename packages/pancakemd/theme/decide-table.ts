import { plainText, slugify } from "./html";

export interface Condition {
	/** Formatted title of the column. */
	title: string;
	options: { key: string; text: string }[];
}

const HEAD = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g;
const ROW = /<tr>([\s\S]*?)<\/tr>/g;
const CELL = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g;
const ANY = /^(?:|-|–|—|\*)$/;

/** Reads the conditions, and puts on every row which answers it fits: "up-to-10|*|yes no". */
export function conditionsOf(html: string): { conditions: Condition[]; html: string } | undefined {
	const body = html.indexOf("<tbody>");
	const titles = Array.from(html.slice(0, Math.max(0, body)).matchAll(HEAD), ([, title = ""]) => title);
	if (titles.length < 2 || body < 0) {
		return undefined;
	}
	const conditions = titles.slice(0, -1).map((title): Condition => ({ title, options: [] }));
	const rows = html.slice(body).replace(ROW, (row: string, inner: string) => {
		const cells = Array.from(inner.matchAll(CELL), ([, cell = ""]) => plainText(cell).trim());
		const fits = conditions.map((condition, i) => keysOf(cells[i] ?? "", condition));
		return row.replace("<tr>", `<tr data-fits="${fits.join("|")}">`);
	});
	const asked = conditions.every((condition) => condition.options.length > 0);
	return asked ? { conditions, html: html.slice(0, body) + rows } : undefined;
}

/** The answers in a cell, separated by a comma and a space. A dash fits every answer. */
function keysOf(cell: string, condition: Condition): string {
	if (ANY.test(cell)) {
		return "*";
	}
	return cell
		.split(/,\s+/)
		.map((text) => {
			const key = slugify(text) || encodeURIComponent(text);
			if (!condition.options.some((option) => option.key === key)) {
				condition.options.push({ key, text });
			}
			return key;
		})
		.join(" ");
}

/** Whether a row can still be the advice. An unanswered question rules nothing out. */
export function rowFits(fits: string, answers: (string | undefined)[]): boolean {
	return fits.split("|").every((keys, i) => {
		const answer = answers[i];
		return answer === undefined || keys === "*" || keys.split(" ").includes(answer);
	});
}
