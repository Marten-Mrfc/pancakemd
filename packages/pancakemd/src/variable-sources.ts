import { existsSync, readFileSync } from "node:fs";

/** The files that variables take their value from, as written: paths from the folder of `variables.yml`. */
export function variableSources(file: string): string[] {
	const text = existsSync(file) ? readFileSync(file, "utf8") : "";
	if (!/\bfrom\b/.test(text)) {
		return [];
	}
	try {
		return Object.values(Object(Bun.YAML.parse(text))).flatMap((value) => {
			const from = Object(value).from;
			return typeof from === "string" ? [from.replace(/#.*$/, "")] : [];
		});
	} catch {
		// The engine says what is wrong with the file.
		return [];
	}
}
