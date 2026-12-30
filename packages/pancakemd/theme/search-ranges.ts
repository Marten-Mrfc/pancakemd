import { words } from "./search-words";

const SKIP = "script, style, svg, [hidden]";

/** Ranges around the words of a text that matched a search. */
export function wordRanges(root: Node, matched: Set<string>, limit = 500): Range[] {
	const ranges: Range[] = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node && ranges.length < limit; node = walker.nextNode()) {
		if (!node.nodeValue?.trim() || node.parentElement?.closest(SKIP)) {
			continue;
		}
		let last = -1;
		for (const { term, start, end } of words(node.nodeValue)) {
			if (matched.has(term) && start !== last) {
				const range = document.createRange();
				range.setStart(node, start);
				range.setEnd(node, end);
				ranges.push(range);
				last = start;
			}
		}
	}
	return ranges;
}

/** Marks ranges without changing the page, in browsers that can. */
export function paint(name: string, ranges: Range[]): void {
	if (typeof Highlight === "undefined") {
		return;
	}
	if (ranges.length === 0) {
		CSS.highlights.delete(name);
		return;
	}
	CSS.highlights.set(name, new Highlight(...ranges));
}
