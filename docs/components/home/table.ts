import { plainText } from "pancakemd/theme/lib/html";

const ROW = /<tr><t[dh]\b[^>]*>(.*?)<\/t[dh]><td[^>]*>(.*?)<\/td><\/tr>/g;

/** The rows of a table with two columns, as text. */
export function pairs(html = ""): [string, string][] {
	return [...html.matchAll(ROW)].map(([, name = "", value = ""]) => [plainText(name), plainText(value)]);
}
