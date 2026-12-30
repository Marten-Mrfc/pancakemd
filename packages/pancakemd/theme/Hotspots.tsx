import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { images, parseHtml, plainText } from "./html";
import { labelHtml } from "./label";
import { uid } from "./uid";

interface Spot {
	x: number;
	y: number;
	name: string;
	html: string;
	hasPin: boolean;
}

const POSITION = /^(\s*(?:<p>)?\s*)\[\s*(-?[\d.]+)\s*%?\s*,\s*(-?[\d.]+)\s*%?\s*\]\s*/;
const EXAMPLE = 'Write "1. [12%, 30%] **Name**: what it does"';

export default function Hotspots(props: ComponentProps, context: RenderContext) {
	const html = props.children?.value ?? "";
	const nodes = parseHtml(html);
	const list = nodes.find((node) => node.tag === "ol" || node.tag === "ul");
	const [image, second, third] = images(list ? html.slice(0, list.start) : html);
	if (!image || !list) {
		context.warn(`:::hotspots needs ${image ? "a numbered list below the image" : "an image above the list"}`, EXAMPLE);
		return <div>{props.children}</div>;
	}
	const hasDark = /\bpc-only-light\b/.test(image.attributes) && /\bpc-only-dark\b/.test(second?.attributes ?? "");
	if (hasDark ? third : second) {
		context.warn(":::hotspots uses only the first of its images");
	}
	const spots = parseHtml(list.inner)
		.filter((node) => node.tag === "li")
		.map((node, i) => readSpot(node.inner, i + 1, context));
	const id = props.id === undefined ? uid(context, "hotspots") : String(props.id);
	const hasNumbers = String(props.numbers ?? true) !== "false";
	const caption = labelHtml(props).value;
	return (
		<figure
			class={hasNumbers ? "pc-hotspots" : "pc-hotspots pc-hotspots-dots"}
			id={id}
			data-legend={props.legend === "visible" ? "visible" : undefined}
			data-author={context.site.dev}
		>
			<div class="pc-hotspots-stage">
				{raw(image.html)}
				{hasDark && raw(second?.html ?? "")}
				{spots.map((spot, i) =>
					spot.hasPin ? (
						<button
							type="button"
							class="pc-hotspots-pin"
							style={`--x:${spot.x}%;--y:${spot.y}%`}
							aria-label={hasNumbers ? `${i + 1}: ${spot.name}` : spot.name}
							aria-expanded="false"
							aria-describedby={`${id}-${i + 1}`}
						>
							{hasNumbers ? i + 1 : ""}
						</button>
					) : null,
				)}
			</div>
			<ol class="pc-hotspots-list">
				{spots.map((spot, i) => (
					<li id={`${id}-${i + 1}`}>{raw(spot.html)}</li>
				))}
			</ol>
			{caption && <figcaption>{raw(caption)}</figcaption>}
		</figure>
	);
}

function readSpot(html: string, number: number, context: RenderContext): Spot {
	const match = POSITION.exec(html);
	const text = match ? html.replace(POSITION, "$1") : html;
	const strong = /<strong>([\s\S]*?)<\/strong>/.exec(text)?.[1];
	const name = plainText(strong ?? text).slice(0, 60) || `Point ${number}`;
	const spot = { x: Number(match?.[2]), y: Number(match?.[3]), name, html: text, hasPin: true };
	if (Number.isNaN(spot.x) || Number.isNaN(spot.y)) {
		context.warn(`hotspot ${number} "${name}" has no position, so it gets no pin`, EXAMPLE);
		return { ...spot, hasPin: false };
	}
	if ([spot.x, spot.y].some((value) => value < 0 || value > 100)) {
		context.warn(`hotspot ${number} "${name}" is at ${spot.x}%, ${spot.y}%, outside the image`, "Use positions from 0% to 100%");
		return { ...spot, x: clamp(spot.x), y: clamp(spot.y) };
	}
	return spot;
}

function clamp(value: number): number {
	return Math.min(100, Math.max(0, value));
}
