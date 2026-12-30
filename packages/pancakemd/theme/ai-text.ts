export type Inline = [text: string, kind?: "code" | "strong"];

export type Block = { kind: "text" | "title"; text: Inline[] } | { kind: "list"; ordered: boolean; items: Inline[][] } | { kind: "code"; text: string };

const FENCE = /^\s*(?:```|~~~)/;
const ITEM = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const TITLE = /^#{1,6}\s+(.*)$/;
const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|!?\[([^\]]*)\]\([^)]*\)/g;
/** The line in a Markdown copy that is there for assistants which only read that file. */
const POINTER = /^All pages of this documentation: .*\n+/m;

/** The Markdown that a small language model writes, also while it is not finished. Links become text, because models make up addresses. */
export function blocksOf(markdown: string): Block[] {
	const blocks: Block[] = [];
	let code: string[] | undefined;
	let isOpen = false;
	for (const line of markdown.split("\n")) {
		if (FENCE.test(line)) {
			if (code) {
				code = undefined;
			} else {
				code = [];
				blocks.push({ kind: "code", text: "" });
			}
			isOpen = false;
			continue;
		}
		const last = blocks.at(-1);
		if (code && last?.kind === "code") {
			code.push(line);
			last.text = code.join("\n");
			continue;
		}
		if (!line.trim()) {
			isOpen = false;
			continue;
		}
		const title = TITLE.exec(line)?.[1];
		if (title !== undefined) {
			blocks.push({ kind: "title", text: inlineOf(title) });
			isOpen = false;
			continue;
		}
		const [, number, item] = ITEM.exec(line) ?? [];
		if (item !== undefined) {
			const ordered = number !== undefined;
			if (last?.kind === "list" && last.ordered === ordered) {
				last.items.push(inlineOf(item));
			} else {
				blocks.push({ kind: "list", ordered, items: [inlineOf(item)] });
			}
			isOpen = true;
			continue;
		}
		const more = inlineOf(line.trim());
		if (isOpen && last?.kind === "text") {
			last.text.push([" "], ...more);
		} else if (isOpen && last?.kind === "list") {
			last.items.at(-1)?.push([" "], ...more);
		} else {
			blocks.push({ kind: "text", text: more });
		}
		isOpen = true;
	}
	return blocks;
}

function inlineOf(text: string): Inline[] {
	const parts: Inline[] = [];
	let from = 0;
	for (const { 0: whole, 1: code, 2: strong, 3: label = "", index } of text.matchAll(INLINE)) {
		if (index > from) {
			parts.push([text.slice(from, index)]);
		}
		parts.push(code !== undefined ? [code, "code"] : strong !== undefined ? [strong, "strong"] : [label]);
		from = index + whole.length;
	}
	return from < text.length ? [...parts, [text.slice(from)]] : parts;
}

/** A page for a language model: without the line about other pages, and not longer than it can read. */
export function readableBy(markdown: string, longest: number): string {
	const text = markdown.replace(POINTER, "").trim();
	if (text.length <= longest) {
		return text;
	}
	const end = text.lastIndexOf("\n", longest);
	return text.slice(0, end > longest / 2 ? end : longest);
}
