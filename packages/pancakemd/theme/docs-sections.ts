export interface Heading {
	level: number;
	text: string;
	/** Line of the page, from 0. */
	line: number;
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** The headings of a page in Markdown, without what looks like one inside a code block. */
export function headingsOf(markdown: string): Heading[] {
	const found: Heading[] = [];
	let fence = "";
	for (const [line, text] of markdown.split("\n").entries()) {
		const mark = FENCE.exec(text)?.[1];
		if (mark && !fence) {
			fence = mark;
			continue;
		}
		if (fence) {
			if (mark?.startsWith(fence) && text.trim() === mark) {
				fence = "";
			}
			continue;
		}
		const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(text);
		if (heading) {
			found.push({ level: heading[1]?.length ?? 1, text: heading[2] ?? "", line });
		}
	}
	return found;
}

/** One section with everything below it, by the text of its heading or by the name in its link. */
export function sectionOf(markdown: string, wanted: string): string | undefined {
	const headings = headingsOf(markdown);
	const name = plain(wanted);
	const at = headings.findIndex(({ text }) => plain(text) === name || /\{#([^}\s]+)\}/.exec(text)?.[1] === wanted);
	const heading = headings[at];
	if (!heading || !name) {
		return undefined;
	}
	const next = headings.slice(at + 1).find(({ level }) => level <= heading.level);
	return `${markdown.split("\n").slice(heading.line, next?.line).join("\n").trim()}\n`;
}

export function outline(markdown: string): string {
	return headingsOf(markdown)
		.filter(({ level }) => level > 1)
		.map(({ level, text }) => `${"  ".repeat(level - 2)}- ${text}`)
		.join("\n");
}

function plain(text: string): string {
	return text
		.replace(/\{#[^}]*\}/, "")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-|-$/g, "");
}
