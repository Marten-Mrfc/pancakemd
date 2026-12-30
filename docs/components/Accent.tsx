import { raw } from "pancakemd";
import css from "./accent/accent.css" with { type: "text" };

/** The first one is the default. */
const COLOURS = { Ink: "#2359a8", Pine: "#0a7d5c", Ribbon: "#c2341d", Plum: "#8a3fa0", Ochre: "#c98a00", Lime: "#b5e61d" };

/** Each choice sets the accent of the page itself, the way one line in a site's own CSS does. It needs no script. */
const rules = Object.values(COLOURS)
	.map((value) => `:root:has(.accent [value="${value}"]:checked){--pc-accent:${value};--chosen:"${value}"}`)
	.join("");

export default function Accent() {
	return (
		<div class="accent">
			<style>{raw(css + rules)}</style>
			<fieldset>
				<legend>Try it on this page</legend>
				{Object.entries(COLOURS).map(([name, value], i) => (
					<label style={`--colour:${value}`}>
						<input type="radio" name="accent" value={value} checked={i === 0} />
						{name}
					</label>
				))}
				<label class="accent-own">
					<input type="color" value={COLOURS.Ink} />
					Your own
				</label>
			</fieldset>
			<pre>
				<code>
					{":root {\n\t--pc-accent: "}
					<b />
					{";\n}"}
				</code>
			</pre>
			<script>{raw(`(${String(listen)})(document.currentScript.parentElement)`)}</script>
		</div>
	);
}

/** Only for a colour of the reader's own. */
function listen(root: HTMLElement): void {
	const { style } = document.documentElement;
	root.addEventListener("input", ({ target }) => {
		const { type, value } = target as HTMLInputElement;
		const isOwn = type === "color";
		style.setProperty("--pc-accent", isOwn ? value : "");
		style.setProperty("--chosen", isOwn ? `"${value}"` : "");
		const radio = isOwn && root.querySelector<HTMLInputElement>(":checked");
		if (radio) {
			radio.checked = false;
		}
	});
}
