import { type ComponentProps, raw } from "pancakemd";
import { parseHtml } from "pancakemd/theme/lib/html";
import { sourceLines } from "./home/source";

const NUMBERS = /<details class="pc-chart-data[\s\S]*?<\/details>/;

/** The Markdown of a chart with bars in a field that can be edited, and the chart, which follows. */
export default function Live(props: ComponentProps) {
	const [source, ...chart] = parseHtml(props.children?.value ?? "").filter(({ tag }) => tag !== "script");
	const text = sourceLines(source?.outer ?? "").map((line) => line.replace(/<[^>]+>/g, "")).join("\n");
	return (
		<div class="live">
			<textarea aria-label="Markdown of the chart" spellcheck={false} autocomplete="off" autocapitalize="off">
				{text}
			</textarea>
			<div class="live-result">{raw(chart.map(({ outer }) => outer).join("").replace(NUMBERS, ""))}</div>
			<script>{raw(`(${String(draw)})(document.currentScript.parentElement)`)}</script>
		</div>
	);
}

/** Sent to the page as text. Draws the bars of the table again after every key. */
function draw(root: HTMLElement): void {
	const field = root.querySelector("textarea");
	const bars = root.querySelector<HTMLElement>(".pc-chart-bars");
	const title = root.querySelector("figcaption");
	const name = bars?.querySelector(".pc-chart-name");
	const group = bars?.querySelector(".pc-chart-group");
	if (!field || !bars || !title || !name || !group) {
		return;
	}
	field.addEventListener("input", () => {
		const rows = [...field.value.matchAll(/^\| *([^|\n]*?) *\| *(\d[\d.]*)([^|\n]*)/gm)].map(([, label = "", number = "", unit = ""]) => ({ label, value: Number(number) || 0, text: number + unit.trimEnd() }));
		const most = Math.max(1, ...rows.map(({ value }) => value));
		title.textContent = /^ *:::chart\[(.*?)\]/m.exec(field.value)?.[1] ?? "";
		while (bars.children.length > rows.length * 2) {
			bars.lastChild?.remove();
		}
		while (bars.children.length < rows.length * 2) {
			bars.append(name.cloneNode(true), group.cloneNode(true));
		}
		rows.forEach(({ label, value, text }, i) => {
			const row = bars.children[i * 2 + 1]?.firstElementChild as HTMLElement;
			(bars.children[i * 2] as HTMLElement).textContent = label;
			row.style.setProperty("--size", String(value / most));
			(row.lastElementChild as HTMLElement).textContent = text;
		});
	});
}
