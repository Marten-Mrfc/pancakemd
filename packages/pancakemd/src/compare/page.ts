import { type Block, blocksIn, findBlock, insideOf } from "./blocks";
import { type Step, compareLists } from "./sequence";

export interface ComparedPage {
	/** The page with a mark at everything that changed. */
	html: string;
	/** How many places changed. */
	places: number;
}

/** Less in common than this, and it is another text instead of a changed one. */
const ALIKE = 0.3;

/** Text in which single words can be marked. */
const TEXT = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "table", "dl", "dt", "dd", "li"]);

/** Too much of its own inside to put marks between the words. */
const COMPLEX = /<(?:pre|svg|button|iframe|video|input|details|math|img|picture|script|style|div)\b/;

/** Parts whose own parts stand below each other, so that a mark can stand at one of those. */
const LISTS = /^<(?:ul|ol|li|blockquote)\b|^<(?:div|section|aside|ol)\b[^>]*\bclass="[^"]*\bpc-(?:steps?|step-body|aside|aside-body|columns?|demo|table)\b/;

/** What is different in each build and no change to a reader: numbers that connect one element with another. */
const COUNTED = /\s(?:id|for|name|aria-(?:controls|labelledby|describedby)|popovertarget|data-(?!value)[\w-]+)="[^"]*"|\s(?:href="#[^"]*")/g;

/** How a block was, for comparing. */
const plain = (html: string) => html.replace(COUNTED, "").replace(/\s+/g, " ").trim();

/** Puts marks at what changed in the text of a page, and leaves the rest of the page as it is. */
export function comparePage(old: string, now: string): ComparedPage {
	const marks = { count: 0 };
	const edits = [...titleEdits(old, now, marks), ...contentEdits(old, now, marks)].sort((a, b) => a.start - b.start);
	let html = "";
	let at = 0;
	for (const { start, end, text } of edits) {
		html += now.slice(at, start) + text;
		at = end;
	}
	html += now.slice(at);
	const last = `href="#change-${marks.count + 1}"`;
	return { html: marks.count > 0 ? html.replace(last, 'href="#change-1"') : html, places: marks.count };
}

/** The text of a page that a comparison looks at, to find a page that moved. */
export function textBlocks(page: string): string[] {
	return content(page).map(({ html }) => plain(html));
}

interface Edit {
	start: number;
	end: number;
	text: string;
}

interface Marks {
	count: number;
}

/** Leads to the next place, so that a reviewer can go along all of them without a script. Says what happened to this one. */
function numbered(marks: Marks, text: string): string {
	marks.count++;
	const [, how = "inside"] = /data-change="(\w+)"/.exec(text) ?? [];
	const name = `Change ${marks.count}, ${how === "inside" ? "changed" : how}`;
	return `<a class="pc-change" id="change-${marks.count}" href="#change-${marks.count + 1}" aria-label="${name}" title="To the next change">${marks.count}</a>`;
}

function titleEdits(old: string, now: string, marks: Marks): Edit[] {
	return ['<h1', '<p class="pc-lead"'].flatMap((open) => {
		const before = findBlock(old, open);
		const after = findBlock(now, open);
		if (!after || (before && plain(before.html) === plain(after.html))) {
			return [];
		}
		const text = before ? withWords(before.html, after.html) : marked(after.html, "added");
		return [{ start: after.start, end: after.end, text: marked(text, before ? "changed" : "added").replace(/^<[^>]*>/, (tag) => tag + numbered(marks, tag)) }];
	});
}

function contentEdits(old: string, now: string, marks: Marks): Edit[] {
	const before = content(old);
	const after = content(now);
	const end = after.at(-1)?.end ?? 0;
	return changedParts(before, after, end).map(({ start, end, text }) => ({ start, end, text: numbered(marks, text) + text }));
}

function content(page: string): Block[] {
	const body = findBlock(page, '<div class="pc-content"') ?? findBlock(page, "<main");
	return body ? blocksIn(page, ...insideOf(body)).filter(({ html }) => html.trim() !== "<span hidden></span>") : [];
}

/** The blocks of the new list that changed, and those of the old list that are gone, at the place where they stood. */
function changedParts(old: Block[], now: Block[], end: number): Edit[] {
	const parts: Edit[] = [];
	for (const step of compareLists(old.map(({ html }) => plain(html)), now.map(({ html }) => plain(html)))) {
		if (step.isSame) {
			continue;
		}
		const gone = old.slice(...step.old);
		for (const block of now.slice(...step.now)) {
			let text = "";
			const at = gone.findIndex((candidate) => candidate.open.split(" ")[0] === block.open.split(" ")[0] && likeness(candidate.html, block.html) >= ALIKE);
			for (const other of gone.splice(0, Math.max(0, at))) {
				text += removed(other);
			}
			const before = at < 0 ? undefined : gone.shift();
			text += before ? changed(before, block) : marked(block.html, "added");
			parts.push({ start: block.start, end: block.end, text });
		}
		if (gone.length > 0) {
			const place = now[step.now[1]]?.start ?? end;
			parts.push({ start: place, end: place, text: gone.map(removed).join("") });
		}
	}
	return parts;
}

function changed(before: Block, after: Block): string {
	if (/\bpc-code\b/.test(after.open)) {
		return marked(withLines(before.html, after.html), "changed");
	}
	if (TEXT.has(after.name) && !COMPLEX.test(after.html) && !COMPLEX.test(before.html)) {
		return marked(withWords(before.html, after.html), "changed");
	}
	if (LISTS.test(after.open)) {
		return marked(withParts(before, after), "inside");
	}
	const was = `<details class="pc-was"><summary>Before</summary>${withoutNames(before.html)}</details>`;
	return marked(after.html, "changed") + was;
}

function withParts(before: Block, after: Block): string {
	const parse = ({ html, open, name }: Block) => blocksIn(html, ...insideOf({ start: 0, end: html.length, html, open, name }));
	const end = after.html.lastIndexOf("</");
	let text = "";
	let at = 0;
	for (const part of changedParts(parse(before), parse(after), end)) {
		text += after.html.slice(at, part.start) + part.text;
		at = part.end;
	}
	return text + after.html.slice(at);
}

function removed({ html }: Block): string {
	return marked(withoutNames(html), "removed");
}

/** Without the names that may stand on a page only once. */
function withoutNames(html: string): string {
	return html.replace(/\sid="[^"]*"/g, "");
}

function marked(html: string, how: "added" | "changed" | "removed" | "inside"): string {
	const open = /^\s*<[a-zA-Z][\w:-]*/.exec(html)?.[0];
	return open ? `${open} data-change="${how}"${html.slice(open.length)}` : `<span data-change="${how}">${html}</span>`;
}

const PIECE = /<(?:"[^"]*"|'[^']*'|[^'">])*>|&[#\w]+;|[\p{L}\p{N}]+|\s+|[^\s<]/gu;
const pieces = (html: string) => html.match(PIECE) ?? [];
const isTag = (piece: string) => piece.startsWith("<");

function likeness(old: string, now: string): number {
	const words = (html: string) => pieces(html).filter((piece) => !isTag(piece) && /[\p{L}\p{N}]/u.test(piece));
	const before = words(old);
	const after = words(now);
	if (before.length + after.length === 0) {
		return 1;
	}
	const left = Map.groupBy(before, (word) => word);
	const shared = after.filter((word) => left.get(word)?.pop() !== undefined).length;
	return (2 * shared) / (before.length + after.length);
}

/** After these tags comes another tag, so no text can stand there. */
const BETWEEN = /^<(?:\/?(?:table|thead|tbody|tfoot|tr|ul|ol|dl)|\/(?:td|th|li|dt|dd))\b/;

/**
 * A sentence that was written again still has a word like "the" in the same place. A few words that stayed, with more
 * that changed on both sides, count as changed too: one old text and one new text read better than a mix.
 */
function readable(steps: Step[], before: string[], after: string[]): Step[] {
	const size = (pieces: string[], [from, to]: [number, number]) => pieces.slice(from, to).filter((piece) => !isTag(piece)).join("").length;
	const changed = (step: Step) => Math.max(size(before, step.old), size(after, step.now));
	const result: Step[] = [];
	for (const step of steps) {
		const [first, kept] = result.slice(-2);
		const isShort = first && kept?.isSame && !after.slice(...kept.now).some(isTag) && size(after, kept.now) <= Math.min(changed(first), changed(step));
		if (isShort) {
			result.splice(-2, 2, { isSame: false, old: [first.old[0], step.old[1]], now: [first.now[0], step.now[1]] });
		} else {
			result.push(step);
		}
	}
	return result;
}

/** Marks words. Only text gets a mark around it, so that the tags stay as they are. */
function withWords(old: string, now: string): string {
	const before = pieces(old);
	const after = pieces(now);
	let text = "";
	let last = "";
	for (const { isSame, old: gone, now: here } of readable(compareLists(before.map(plainPiece), after.map(plainPiece)), before, after)) {
		const list = after.slice(...here);
		if (isSame) {
			text += list.join("");
			last = list.findLast(isTag) ?? last;
			continue;
		}
		const lost = before.slice(...gone).filter((piece) => !isTag(piece)).join("");
		if (lost.trim() && !BETWEEN.test(last)) {
			text += `<del>${lost}</del>`;
		}
		text += list.join("").replace(/(<(?:"[^"]*"|'[^']*'|[^'">])*>)|[^<]+/g, (piece, tag) => (tag || !piece.trim() ? piece : `<ins>${piece}</ins>`));
		last = list.findLast(isTag) ?? last;
	}
	return text;
}

const plainPiece = (piece: string) => (isTag(piece) ? plain(piece) : piece.trim() || " ");

const LINE = /<span class="pc-line[^"]*"[^>]*>[^\n]*\n<\/span>|<span class="pc-line[^"]*"[^>]*>[^\n]*?<\/span>(?=<\/code>)/g;

function withLines(old: string, now: string): string {
	const before = old.match(LINE) ?? [];
	const after = [...now.matchAll(LINE)];
	const first = after[0];
	const final = after.at(-1);
	if (!first || !final) {
		return now;
	}
	const text = compareLists(before, after.map(([line]) => line)).map(({ isSame, old: gone, now: here }) => {
		const lines = after.slice(...here).map(([line]) => line);
		return isSame ? lines.join("") : before.slice(...gone).map((line) => marked(line, "removed")).join("") + lines.map((line) => marked(line, "added")).join("");
	});
	return now.slice(0, first.index) + text.join("") + now.slice(final.index + final[0].length);
}
