/**
 * The files of the theme that a site can import from `pancakemd/theme/lib/`, with the names that keep working in later
 * versions. Everything else there belongs to the default components and can change at any time.
 */
export const PUBLIC_HELPERS: Record<string, string[]> = {
	"client-tools": ["motion", "onceVisible", "remember"],
	clipboard: ["announce", "copy"],
	html: ["HtmlNode", "attribute", "parseHtml", "plainText"],
	label: ["labelHtml", "labelText"],
	list: ["ListItem", "ParsedList", "parseList"],
	tones: ["TONES", "toneOf"],
	uid: ["firstOnPage", "uid"],
};

const IMPORT = /(?:(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s+from\s+|import\()"pancakemd\/theme\/(?:lib\/)?([a-z][\w.-]*)"/g;

/** What a script takes from the theme without a promise that it stays, such as "glide" or "html (slugify)". */
export function privateHelpers(source: string): string[] {
	const found = new Map<string, string[]>();
	for (const [, list = "", file = ""] of source.matchAll(IMPORT)) {
		const names = list.split(",").map((name) => name.trim().replace(/^type\s+/, "").replace(/\s+as\s.*$/, "")).filter(Boolean);
		const kept = PUBLIC_HELPERS[file];
		const unsure = names.filter((name) => !kept?.includes(name));
		if (!kept || unsure.length > 0) {
			found.set(file, [...(found.get(file) ?? []), ...unsure]);
		}
	}
	return [...found].map(([file, names]) => (PUBLIC_HELPERS[file] ? `${file} (${names.join(", ")})` : file)).sort();
}
