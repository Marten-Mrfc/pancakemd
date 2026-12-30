import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { drawDiagram } from "pancakemd/diagram";
import { firstOnPage, uid } from "./uid";

const Code = component("Code");
const Icon = component("Icon");

/** A `mermaid` block, drawn while the site builds. Without the renderer, or with a mistake in it, the page shows the source. */
export default function Diagram(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const source = String(props.code ?? "");
	const svg = draw(source, context);
	if (svg === undefined) {
		return <Code {...props} />;
	}
	const name = String(props.title ?? /^\s*accTitle\s*:\s*(.+)$/m.exec(source)?.[1] ?? "");
	return (
		<figure class="pc-diagram" aria-label={name ? t("diagram.name", { name }) : t("diagram")}>
			<div class="pc-diagram-canvas" style={`--pc-drawn: ${widthOf(svg)}px`}>
				{raw(svg)}
			</div>
			<button type="button" class="pc-diagram-open" aria-label={t("diagram.open")} title={t("diagram.open")}>
				<Icon name="maximize-2" />
			</button>
			{props.title && <figcaption>{String(props.title)}</figcaption>}
		</figure>
	);
}

const widthOf = (svg: string) => Math.ceil(Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(svg)?.[1] ?? 0));

function draw(source: string, context: RenderContext): string | undefined {
	try {
		const svg = drawDiagram(source, uid(context, "diagram"));
		if (svg === undefined && firstOnPage(context, "no-diagrams")) {
			context.warn("this page has a diagram, and the package that draws them is not installed", "Run npm install -D @mermanjs/node. Until then the page shows the source.");
		}
		return svg;
	} catch (error) {
		context.warn(`the diagram has a mistake: ${error instanceof Error ? error.message : error}`, "The page shows the source instead.");
		return undefined;
	}
}
