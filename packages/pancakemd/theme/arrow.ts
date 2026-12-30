import { parseHtml } from "./html";

const ARROW = /\s*(?:→|-&gt;)\s*/;

/** The first arrow in the text itself, so an arrow inside code or a link does not count. */
export function findArrow(html: string): { from: number; to: number } | undefined {
	for (const node of parseHtml(html)) {
		const match = node.tag ? null : ARROW.exec(node.outer);
		if (match) {
			return { from: node.start + match.index, to: node.start + match.index + match[0].length };
		}
	}
	return undefined;
}
