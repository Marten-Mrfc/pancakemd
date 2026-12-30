import { hyperlink } from "./terminal";

export const DOCS = "https://pancakemd.com/";

/** A name that opens its page of the documentation. */
export function docsLink(text: string, page: string): string {
	return hyperlink(text, DOCS + page);
}

/** The code of a problem, which opens what to do about that kind. */
export function codeLink(code: string): string {
	return docsLink(code, `reference/problems/#${code.split("/")[0]}`);
}
