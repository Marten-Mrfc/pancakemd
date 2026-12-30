import type { RenderContext } from "pancakemd";

export const TONES = ["info", "tip", "success", "warning", "danger", "note", "special"];

/** The tone a writer asked for. An unknown one is reported and becomes "note". */
export function toneOf(value: unknown, context: RenderContext): string {
	const tone = String(value);
	if (TONES.includes(tone)) {
		return tone;
	}
	context.warn(`unknown tone "${tone}"`, `Use one of ${TONES.join(", ")}`);
	return "note";
}
