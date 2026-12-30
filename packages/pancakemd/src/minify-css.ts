/** Text that must stay as it is: strings and unquoted addresses. */
const KEEP = String.raw`("(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|url\([^"')]*\))`;
const COMMENT = new RegExp(String.raw`${KEEP}|/\*[\s\S]*?\*/`, "g");
const ZERO = new RegExp(String.raw`${KEEP}|(?<![\w.#-])(-?)0(?=\.\d)`, "g");
const SPACE = new RegExp(String.raw`${KEEP}|\s*;?\s*(})\s*|\s*([{;,>])\s*|(:)\s+|\s+`, "g");

/** Removes comments, white space, the last ";" of a block and the 0 of 0.5, and nothing else, so what a user writes always means the same after a build. */
export function minifyCss(css: string): string {
	return css
		.replace(COMMENT, (_match, kept) => kept ?? " ")
		.replace(ZERO, (_match, kept, sign) => kept ?? sign)
		.replace(SPACE, (_match, kept, end, mark, colon) => kept ?? end ?? mark ?? colon ?? " ")
		.trim();
}
