import { type ComponentProps, raw } from "pancakemd";

/** The first one is chosen. */
const COLOURS = { Ocean: "#1746c9", Pine: "#0a7d5c", Brick: "#c2341d", Plum: "#8a3fa0", Honey: "#8f5a00" };

/** The first one is the colour that the page has already, which is lighter in the dark. */
const RULES = Object.values(COLOURS)
	.map((value, i) => `:root:has(.paint [value="${value}"]:checked){--chosen:"${value}"${i > 0 ? `;--pc-accent:${value};--poster:${value}` : ""}}`)
	.join("");

/** A choice of colours, the one line of CSS that sets it, and a piece of a docs page. The colour is set for the whole page, as that line does. It needs no script. */
export default function Paint(props: ComponentProps) {
	return (
		<div class="paint">
			<style>{raw(RULES)}</style>
			<div class="paint-choice">
				<fieldset aria-label="Colour">
					{Object.entries(COLOURS).map(([name, value], i) => (
						<label style={`--colour:${value}`}>
							<input type="radio" name="paint" value={value} checked={i === 0} />
							{name}
						</label>
					))}
				</fieldset>
				<p class="paint-file">components/brand.css</p>
				<pre>
					<code>
						{":root {\n  --pc-accent: "}
						<b />
						{";\n}"}
					</code>
				</pre>
			</div>
			<div class="paint-page" inert>
				<div class="paint-title">Retries</div>
				{props.children}
				<span class="pc-button">Start a worker</span>
			</div>
		</div>
	);
}
