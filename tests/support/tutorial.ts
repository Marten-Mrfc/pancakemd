import { readFileSync } from "node:fs";
import { join } from "node:path";

const PAGE = join(import.meta.dir, "../../docs/content/guide/first-site.md");

/** The site that somebody has at the end of the tutorial, by path. A later block with the same name takes the place of an earlier one. */
export function tutorialFiles(): Record<string, string> {
	const blocks = readFileSync(PAGE, "utf8").matchAll(/^(`{3,})\w+ title="([^"]+)"\n([\s\S]*?)^\1$/gm);
	return Object.fromEntries([...blocks].map(([, , path = "", text = ""]) => [path, text]));
}
