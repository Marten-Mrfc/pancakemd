import { type ComponentProps, raw } from "pancakemd";
import { PANCAKE } from "./home/pancake";
import { pairs } from "./home/table";

/** A table of tools and seconds, ours first, as bars. The button lets them grow again in the time that each tool really took. */
export default function Race(props: ComponentProps) {
	const rows = pairs(props.children?.value).map(([name, time]) => ({ name, time, seconds: Number(time) }));
	const slowest = Math.max(...rows.map(({ seconds }) => seconds));
	return (
		<div class="race">
			<ul>
				{rows.map(({ name, time, seconds }, i) => (
					<li style={`--part:${(seconds / slowest).toFixed(4)};--time:${seconds}s`}>
						<span class="race-name">{name}</span>
						<span class="race-bar">{i === 0 && raw(PANCAKE)}</span>
						<span class="race-time">{time} s</span>
					</li>
				))}
			</ul>
			<button type="button" class="race-start" hidden>
				<span>Run it in real time</span>
				<span>Stop</span>
			</button>
			<script>{raw(`(${String(race)})(document.currentScript.parentElement)`)}</script>
		</div>
	);
}

/** Sent to the page as text. It moves only after a click, and the same button stops it. */
function race(root: HTMLElement): void {
	const button = root.querySelector("button");
	if (!button) {
		return;
	}
	button.hidden = false;
	button.addEventListener("click", () => root.toggleAttribute("data-running"));
	root.addEventListener("animationend", ({ target }) => {
		if ((target as HTMLElement).matches("li:last-child .race-bar")) {
			root.removeAttribute("data-running");
		}
	});
}
