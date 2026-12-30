import { parseHtml } from "pancakemd/theme/lib/html";

/** A heading of the third level with everything up to the next one. */
export interface Headed {
	heading: string;
	body: string[];
}

export function headed(html = ""): Headed[] {
	const parts: Headed[] = [];
	for (const { tag, outer } of parseHtml(html)) {
		if (tag === "h3") {
			parts.push({ heading: outer, body: [] });
		} else if (outer.trim()) {
			parts.at(-1)?.body.push(outer);
		}
	}
	return parts;
}
