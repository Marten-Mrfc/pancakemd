import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { imageSize, images, parseHtml } from "./html";
import { labelText } from "./label";

const Icon = component("Icon");
const EXAMPLE = 'Write ":::compare[Before|After]" around two images or two code blocks';

export default function Compare(props: ComponentProps, context: RenderContext) {
	const html = props.children?.value ?? "";
	const found = images(html);
	const isImages = found.length === 2;
	const sides = isImages ? found.map((image) => image.html) : parseHtml(html).map((node) => node.outer);
	if (sides.length !== 2) {
		context.warn(`:::compare needs two things to compare and has ${sides.length}`, EXAMPLE);
		return <div>{props.children}</div>;
	}
	const [size, other] = found.map((image) => imageSize(image.attributes));
	if (isImages && size && other && Math.abs(size.width / size.height - other.width / other.height) > 0.01) {
		context.warn(
			`the images of :::compare have different shapes (${size.width}x${size.height} and ${other.width}x${other.height})`,
			"Use two images of the same size",
		);
	}
	const names = labelText(props).split("|");
	const before = names[0]?.trim() || context.t("compare.before");
	const after = names[1]?.trim() || context.t("compare.after");
	const start = startOf(props.start, context);
	const isVertical = props.orientation === "vertical";
	return (
		<figure
			class="pc-compare"
			id={props.id as string | undefined}
			style={`--pc-compare-start:${start};--pc-compare-ratio:${isImages && size ? size.width / size.height : "auto"}`}
			data-kind={isImages ? "images" : "blocks"}
			data-orientation={isVertical ? "vertical" : "horizontal"}
			data-hover={props.hover === true}
		>
			<div class="pc-compare-side pc-compare-before">
				<span class="pc-compare-label">{before}</span>
				{raw(sides[0] ?? "")}
			</div>
			<div class="pc-compare-side pc-compare-after">
				<span class="pc-compare-label">{after}</span>
				{raw((sides[1] ?? "").replace(/^(?:<picture><source[^>]*>)?<img /, '$&fetchpriority="high" '))}
			</div>
			<input
				class="pc-compare-range"
				type="range"
				min="0"
				max="100"
				value={start}
				aria-label={context.t("compare.position", { before, after })}
				aria-valuetext={`${start}% ${before}`}
				aria-orientation={isVertical ? "vertical" : undefined}
				data-name={before}
			/>
			<span class="pc-compare-handle">
				<span class="pc-compare-knob">
					<Icon name={isVertical ? "chevrons-up-down" : "chevrons-left-right"} />
				</span>
			</span>
		</figure>
	);
}

function startOf(value: unknown, context: RenderContext): number {
	const start = Number.parseFloat(String(value ?? 50));
	if (start >= 0 && start <= 100) {
		return start;
	}
	context.warn(`:::compare cannot start at "${String(value)}"`, "Use a number from 0 to 100");
	return 50;
}
