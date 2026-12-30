import { expect, test } from "bun:test";
import { chartData, niceScale, readNumber } from "../../packages/pancakemd/theme/chart-data";

test("reads numbers as people write them", () => {
	const cases = { "1,284": 1284, "12.9 ms": 12.9, "€ 4,20": 4.2, "−5%": -5, "1.234,5": 1234.5, "1,234.5": 1234.5, "1 200 W": 1200, "1.200.000": 1200000, "0.4": 0.4 };
	for (const [text, value] of Object.entries(cases)) {
		expect(readNumber(text)).toBe(value);
	}
	expect(readNumber("none")).toBeUndefined();
});

test("a scale has round steps and starts at zero unless the values are far from it", () => {
	expect(niceScale([180, 1240]).ticks).toEqual([0, 500, 1000, 1500]);
	expect(niceScale([2700, 4000]).ticks).toEqual([2500, 3000, 3500, 4000]);
	expect(niceScale([5, 5]).ticks.length).toBeGreaterThan(1);
	expect(niceScale([-6, 1.5]).min).toBeLessThanOrEqual(-6);
	expect(niceScale([0, 0]).max).toBeGreaterThan(0);
});

test("keeps the table, finds the unit and reports text", () => {
	const row = (...cells: string[]) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
	const table = `<div class="pc-table"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody>${row("x", "1 ms")}${row("y", "")}${row("z", "soon")}</tbody></table></div>`;
	const warnings: string[] = [];
	const data = chartData(`<p>Before</p>${table}<p>After</p>`, (message) => void warnings.push(message));
	expect(data).toMatchObject({ before: "<p>Before</p>", table, after: "<p>After</p>", series: ["B"], unit: " ms" });
	expect(data?.rows.map((entry) => entry.cells[0]?.value)).toEqual([1, undefined, undefined]);
	expect(warnings).toEqual(['"soon" in the chart is not a number']);
});
