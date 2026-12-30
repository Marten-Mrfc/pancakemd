import type { RenderContext } from "pancakemd";

/** The engine labels folds in English. This puts the labels in the language of the page. */
export function foldText(html: string, t: RenderContext["t"]): string {
	if (!html.includes('"pc-fold"')) {
		return html;
	}
	return html.replace(/<summary>(\d+) (more frame|line)s?<\/summary>/g, (_, count: string, what: string) => {
		const key = what === "line" ? "code.lines" : "log.frames";
		return `<summary>${t(key, { count: Number(count) })}</summary>`;
	});
}
