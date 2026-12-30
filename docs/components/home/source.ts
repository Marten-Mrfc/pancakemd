import { plainText } from "pancakemd/theme/lib/html";

/** The lines of a highlighted code block as HTML, each without the line break inside it. */
export function sourceLines(html: string): string[] {
	const lines = html.slice(html.indexOf("<code>") + 6, html.lastIndexOf("</code>")).split(/(?=<span class="pc-line")/);
	return lines.filter((line) => line !== "").map((line) => line.replace(/\s+(?=(<\/span>)*\s*$)/, ""));
}

/** The lines of a Markdown file in groups: the frontmatter, and then one for each block that it makes on the page. */
export function markdownBlocks(html: string): string[][] {
	const groups: string[][] = [];
	let group: string[] = [];
	let open = "";
	for (const line of sourceLines(html)) {
		const text = plainText(line);
		if (text === "" && open === "") {
			if (group.length > 0) {
				groups.push(group);
			}
			group = [];
			continue;
		}
		group.push(line);
		const fence = /^(---$|```|:::)/.exec(text)?.[1] ?? "";
		if (open === "") {
			open = fence;
		} else if (fence === open && /^\W+$/.test(text)) {
			open = "";
		}
	}
	return group.length > 0 ? [...groups, group] : groups;
}
