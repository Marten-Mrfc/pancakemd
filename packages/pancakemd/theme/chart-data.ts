import { parseHtml, plainText } from "./html";

export interface ChartCell {
	html: string;
	/** Undefined for an empty cell and for text without a number. */
	value: number | undefined;
}

export interface ChartData {
	before: string;
	table: string;
	after: string;
	series: string[];
	rows: { name: string; cells: ChartCell[] }[];
	/** What stands behind every number, such as " ms", when that is the same everywhere. */
	unit: string;
}

export interface Scale {
	min: number;
	max: number;
	ticks: number[];
}

type Warn = (message: string, hint?: string) => void;

const TABLE = /(?:<div class="pc-table">\s*)?<table\b[\s\S]*?<\/table>(?:\s*<\/div>)?/;
const NUMBER = /[-−]?\d(?:[\d.,\s\u00a0\u202f]*\d)?/;
const EMPTY = /^(?:[-–—]|n\/?a)?$/i;
const STEPS = [1, 2, 2.5, 5, 10];

/** Reads a table: the first column names the rows, every other column is a series. */
export function chartData(html: string, warn: Warn): ChartData | undefined {
	const match = TABLE.exec(html);
	if (!match) {
		return undefined;
	}
	const [table] = match;
	const lines = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(([, row]) => parseHtml(row ?? "").filter(({ tag }) => tag === "td" || tag === "th"));
	const [head = [], ...body] = lines.map((cells) => cells.map((cell) => cell.inner.trim()));
	const units = new Set<string>();
	const rows = body.map(([name = "", ...cells]) => ({
		name,
		cells: head.slice(1).map((_, i): ChartCell => {
			const cell = cells[i] ?? "";
			const text = plainText(cell);
			const value = readNumber(text);
			if (value === undefined && !EMPTY.test(text)) {
				warn(`"${text}" in the chart is not a number`, "Leave a cell empty when there is no value");
			}
			if (value !== undefined) {
				units.add(text.replace(NUMBER, "\0").split("\0").at(-1)?.trimEnd() ?? "");
			}
			return { html: cell, value };
		}),
	}));
	const [unit = ""] = units;
	return {
		before: html.slice(0, match.index),
		table,
		after: html.slice(match.index + table.length),
		series: head.slice(1),
		rows,
		unit: units.size === 1 ? unit : "",
	};
}

/** Reads "1,284", "12.9 ms", "€ 4,20" and "−5%". A single comma before three digits separates thousands. */
export function readNumber(text: string): number | undefined {
	const digits = NUMBER.exec(text)?.[0].replace(/[\s\u00a0\u202f]/g, "").replace("−", "-");
	if (!digits) {
		return undefined;
	}
	const comma = digits.lastIndexOf(",");
	const point = digits.lastIndexOf(".");
	const hasDecimalComma = comma > point && (point >= 0 || !/^-?\d{1,3}(?:,\d{3})+$/.test(digits));
	const hasThousandPoints = comma < 0 && digits.split(".").length > 2;
	const plain = hasDecimalComma ? digits.replaceAll(".", "").replace(",", ".") : digits.replaceAll(",", "");
	const value = Number.parseFloat(hasThousandPoints ? plain.replaceAll(".", "") : plain);
	return Number.isNaN(value) ? undefined : value;
}

/** A range with round numbers. It starts at zero unless all values lie close together far from it. */
export function niceScale(values: number[], count = 4): Scale {
	const low = Math.min(...values);
	const high = Math.max(...values);
	const from = low > 0 && low < high / 2 ? 0 : low;
	const to = high < 0 && high > low / 2 ? 0 : high;
	const rough = (to - from || Math.abs(to) || 1) / count;
	const power = 10 ** Math.floor(Math.log10(rough));
	const step = power * (STEPS.find((size) => size * power >= rough * 0.999) ?? 10);
	const min = Math.floor(from / step + 1e-9) * step;
	const max = Math.max(min + step, Math.ceil(to / step - 1e-9) * step);
	const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toPrecision(12)));
	return { min, max, ticks };
}
