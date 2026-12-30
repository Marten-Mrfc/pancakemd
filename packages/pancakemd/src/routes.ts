/** A number for the order in front of a name. Dates and versions, such as `3-10-changes`, are part of the name. */
const ORDER = /^(?:\(\d{1,3}\) *(?=.)|(?![\d\-_. ]+$|[1-9]\d?-\d{1,2}(?:-|$)|\d+\.x(?:-|$))\d{1,3}(?:[-_][-_ ]*(?=.)|[. ]\s*(?=\D)))/;

/** The address for a path such as "/02-install.md" or "/reference/config". The engine uses the same rules. */
export function pageRoute(path: string): string {
	const parts = path.replace(/^(\/?)_(?!index\.)/, "$1").replace(/\.(?:mdx?|MD|markdown|[QqRr]md|livemd|ipynb)$|(?<= [0-9a-f]{32})\.csv$/, "").split("/").filter((part) => part && part !== ".");
	if (/^(?:(?:_|\(\d{1,3}\))?index|readme)$/i.test(parts.at(-1) ?? "")) {
		parts.pop();
	}
	const clean = parts.map((part) => part.replace(/ [0-9a-f]{28}([0-9a-f]{4})$/, "-$1").replace(ORDER, "").split(/\s/).map(withoutSigns).join("-"));
	const last = clean.length - 1;
	const route = clean.map((part) => (part.endsWith(".md") || (last === 0 && part.endsWith(".txt")) ? part.replace(/\.(?=\w+$)/, "-") : part));
	return route.length > 0 ? `/${route.join("/")}/` : "/";
}

/** Takes out the signs that end or escape an address: `C#` becomes `C-sharp`, and `Why?` becomes `Why`. */
function withoutSigns(part: string): string {
	return /[#?%]/.test(part) ? part.replace(/(?<=.)#$/, "-sharp").replaceAll("#", "-").replace(/[?%]/g, "") || "-" : part;
}
