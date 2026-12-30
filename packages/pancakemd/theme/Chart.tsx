import { type ComponentProps, type Html, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { type ChartData, type Scale, chartData, niceScale } from "./chart-data";
import { plainText } from "./html";
import { labelHtml, labelText } from "./label";

const Icon = component("Icon");
const MOST_SERIES = 8;
const TYPES = ["bar", "line"];
const WIDE_CHARACTERS = 40;
/** With room for readers who set their own space between letters. */
const PHONE_CHARACTERS = 28;
/** So that nobody needs the colours to tell the lines apart. The first is a whole line. */
const DASHES = ["", "7 5", "1 5", "9 5 1 5", "3 5", "13 5", "5 4 1 4 1 4", "13 5 5 5"];

/** Draws the table inside it. The table itself stays below the chart, for readers who want the numbers. */
export default function Chart(props: ComponentProps, context: RenderContext) {
	const data = chartData(props.children?.value ?? "", context.warn);
	const values = data?.rows.flatMap((row) => row.cells.flatMap((cell) => cell.value ?? [])) ?? [];
	if (!data || values.length === 0) {
		context.warn(":::chart needs a table with numbers", "The first column names the rows, every other column is a series");
		return <div>{props.children}</div>;
	}
	const type = String(props.type ?? "bar");
	if (!TYPES.includes(type)) {
		context.warn(`unknown chart type "${type}"`, `Use one of ${TYPES.join(", ")}`);
	}
	if (data.series.length > MOST_SERIES) {
		context.warn(`a chart with ${data.series.length} series cannot be read`, `Colours can keep ${MOST_SERIES} apart. Split the table`);
	}
	const title = labelHtml(props).value;
	const name = labelText(props, context.t("chart"));
	const isSingle = data.series.length === 1;
	const isLine = type === "line" && data.rows.length > 1;
	return (
		<figure class="pc-tool pc-chart" data-type={isLine ? "line" : "bar"} data-single={isSingle}>
			{title && <figcaption class="pc-tool-title">{raw(title)}</figcaption>}
			{raw(data.before)}
			{!isSingle && (
				<ul class="pc-chart-legend">
					{data.series.map((series, i) => (
						<li>
							{isLine ? <LineMark series={i} /> : <i class="pc-chart-bar" style={color(i)} />}
							{raw(series)}
						</li>
					))}
				</ul>
			)}
			{isLine ? <Lines data={data} scale={niceScale(values)} name={name} /> : <Bars data={data} values={values} name={name} />}
			<details class="pc-chart-data pc-more">
				<summary>
					<Icon name="chevron-right" class="pc-chevron" />
					{context.t("chart.data")}
				</summary>
				{raw(data.table)}
			</details>
			{raw(data.after)}
		</figure>
	);
}

function LineMark({ series }: { series: number }): Html {
	return (
		<svg class="pc-chart-mark" viewBox="0 0 24 4" aria-hidden="true">
			<path class="pc-chart-line" style={color(series)} stroke-dasharray={DASHES[series % MOST_SERIES] || undefined} d="M1 2H23" />
		</svg>
	);
}

function Bars({ data, values, name }: { data: ChartData; values: number[]; name: string }): Html {
	const min = Math.min(0, ...values);
	const range = Math.max(0, ...values) - min || 1;
	return (
		<div class="pc-chart-bars" role="img" aria-label={name}>
			{data.rows.map((row) => (
				<>
					<div class="pc-chart-name">{raw(row.name)}</div>
					<div class="pc-chart-group">
						{row.cells.map(({ html, value }, i) =>
							value === undefined ? null : (
								<div class="pc-chart-row" style={`${color(i)};--from:${share(Math.min(value, 0) - min, range)};--size:${share(Math.abs(value), range)}`}>
									<div class="pc-chart-bar" data-negative={value < 0} />
									<span>{raw(html)}</span>
								</div>
							),
						)}
					</div>
				</>
			))}
		</div>
	);
}

function Lines({ data, scale, name }: { data: ChartData; scale: Scale; name: string }): Html {
	const { rows, series, unit } = data;
	const x = (i: number) => round((i / (rows.length - 1)) * 100);
	const y = (value: number) => round((1 - (value - scale.min) / (scale.max - scale.min)) * 100);
	const longest = Math.max(...rows.map((row) => plainText(row.name).length));
	const every = (room: number) => Math.ceil(rows.length / Math.max(2, Math.floor(room / (longest + 2))));
	const wide = every(WIDE_CHARACTERS);
	const phone = every(PHONE_CHARACTERS);
	return (
		<div class="pc-chart-lines">
			<div class="pc-chart-axis" aria-hidden="true">
				{scale.ticks.map((tick) => (
					<span style={`--y:${y(tick)}%`}>
						{tick.toLocaleString("en")}
						{unit}
					</span>
				))}
			</div>
			<div class="pc-chart-plot" role="group" aria-label={name}>
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
					{scale.ticks.map((tick) => (
						<path class="pc-chart-grid" d={`M0 ${y(tick)}H100`} />
					))}
					<g class="pc-chart-ink">
						{series.map((_, s) => {
							const points = rows.map((row, i) => ({ x: x(i), value: row.cells[s]?.value }));
							const line = pathOf(points.map((point) => (point.value === undefined ? undefined : `${point.x} ${y(point.value)}`)));
							const isWhole = points.every((point) => point.value !== undefined);
							return (
								<>
									{series.length === 1 && isWhole && <path class="pc-chart-area" d={`${line}V100H0Z`} />}
									<path class="pc-chart-line" style={color(s)} stroke-dasharray={DASHES[s % MOST_SERIES] || undefined} d={line} />
								</>
							);
						})}
					</g>
				</svg>
				{series.map((_, s) => {
					const last = rows.findLastIndex((row) => row.cells[s]?.value !== undefined);
					const value = rows[last]?.cells[s]?.value;
					return value === undefined ? null : <i class="pc-chart-dot" style={`${color(s)};--x:${x(last)}%;--y:${y(value)}%`} />;
				})}
			</div>
			<div class="pc-chart-names" aria-hidden="true">
				{rows.map((row, i) =>
					i % wide === 0 || i % phone === 0 ? (
						<span style={`--x:${x(i)}%`} data-room={i % phone !== 0 ? "wide" : i % wide !== 0 ? "phone" : undefined}>
							{raw(row.name)}
						</span>
					) : null,
				)}
			</div>
		</div>
	);
}

/** A missing value leaves a gap. The empty move makes a value between two gaps visible as a point. */
function pathOf(points: (string | undefined)[]): string {
	return points.map((point, i) => (point === undefined ? "" : points[i - 1] === undefined ? `M${point}h0` : `L${point}`)).join("");
}

function color(series: number): string {
	const at = (series % MOST_SERIES) + 1;
	return `--c:var(--pc-chart-${at});--p:var(--pc-chart-pattern-${at})`;
}

function share(part: number, whole: number): number {
	return Math.round((part / whole) * 10_000) / 10_000;
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}
