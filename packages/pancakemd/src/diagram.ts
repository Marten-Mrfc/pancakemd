const ID = "pc-diagram-id";
const TONES = ["info", "warning", "success", "special", "tip", "danger", "note", "accent"];

/** The part of the renderer's API that is used here, so that PancakeMD compiles without it. */
interface DiagramEngine {
	renderSvgSync(source: string): string;
}

/** Each colour the renderer gets is a stand-in: the drawing gets the token of the site in its place, and follows its themes. */
const TOKENS = {
	"#fdfefe": "var(--pc-bg)",
	"#f4f6f7": "var(--pc-surface)",
	"#edf1f3": "var(--pc-inset)",
	"#fff4d1": "var(--pc-warning-soft)",
	"#0f6f73": "var(--pc-bg)",
	"#c3cad1": "var(--pc-border-strong)",
	"#5b6671": "var(--pc-muted)",
	"#dfe4e8": "var(--pc-border)",
	"#1c2329": "var(--pc-text)",
	"#5b6670": "var(--pc-muted)",
	"#1c2328": "var(--pc-text)",
	"#4a3c12": "var(--pc-text)",
	"#fefdfe": "var(--pc-text)",
	"#2f6fd1": "var(--pc-info)",
	"#2c8a46": "var(--pc-success)",
	"#b97a01": "var(--pc-warning)",
	"#cf3d3e": "var(--pc-danger)",
};

const standIn = (n: number) => `#${n.toString(16)}`;
const INK = TONES.map((_, i) => standIn(0x205060 + i));
const FILL = TONES.map((_, i) => standIn(0xd0e0f0 + i));
const COLORS = new Map<string, string>([
	...Object.entries(TOKENS),
	...TONES.flatMap((tone, i): [string, string][] => [
		[INK[i] ?? "", `var(--pc-${tone}-text)`],
		[FILL[i] ?? "", `color-mix(in oklab, var(--pc-${tone}) 24%, var(--pc-bg))`],
	]),
]);

function themeDocument() {
	const [canvas, node, container, callout, emphasis, border, connector, guide, text, muted, title, onCallout, onEmphasis, info, success, warn, danger] =
		Object.keys(TOKENS);
	return {
		schema_version: 2,
		id: "pancakemd",
		name: "PancakeMD",
		default_appearance: "light",
		typography: { sans: ["Inter", "Arial", "sans-serif"], base_size_px: 14, title_weight: 600, label_weight: 500 },
		form: { density: "balanced", radius: 3, container_radius: 3, stroke_width: 1, connector_width: 1.5, edge_style: "curved", elevation: "flat" },
		seed: { canvas, ink: text, accent: emphasis, surface: node, callout, info, success, warn, danger },
		roles: {
			canvas,
			"surface.node": node,
			"surface.container": container,
			"surface.callout": callout,
			"surface.emphasis": emphasis,
			"stroke.border": border,
			"stroke.connector": connector,
			"stroke.guide": guide,
			"text.primary": text,
			"text.muted": muted,
			"text.title": title,
			"text.callout": onCallout,
			"text.on_emphasis": onEmphasis,
			"status.info": info,
			"status.success": success,
			"status.warn": warn,
			"status.danger": danger,
		},
		appearances: { light: { data: { ink: INK, fill: FILL, fill_ink: text } } },
	};
}

let engine: DiagramEngine | undefined;
const drawn = new Map<string, string>();

/** What loads the renderer is in `diagram-engine.ts`, because this file is part of what users type-check. */
export async function useDiagrams(create: (options: object) => Promise<DiagramEngine>): Promise<void> {
	engine = await create({
		bindingOptions: { theme: { document: themeDocument(), appearance: "light" }, svg: { profile: "auto", diagram_id: ID } },
	});
}

/** Draws a Mermaid diagram in the colours of the site. Undefined when the renderer is not installed, and throws on a mistake in the source. */
export function drawDiagram(source: string, id: string): string | undefined {
	if (!engine) {
		return undefined;
	}
	let svg = drawn.get(source);
	if (svg === undefined) {
		svg = inSiteColors(engine.renderSvgSync(source));
		drawn.set(source, svg);
	}
	return svg.replaceAll(ID, id);
}

function inSiteColors(svg: string): string {
	return svg
		.replace(/#[0-9a-f]{6}\b/gi, (color) => COLORS.get(color.toLowerCase()) ?? color)
		.replace(/font-family="[^"]*mono[^"]*"/gi, 'font-family="var(--pc-font-mono)"')
		.replace(/font-family="(?!var)[^"]*"/g, 'font-family="var(--pc-font)"');
}
