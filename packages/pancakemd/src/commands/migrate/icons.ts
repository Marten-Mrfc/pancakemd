import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OTHER_ICONS } from "../../icon-names";
import { PACKAGE } from "../../package-dir";

let known: Set<string> | undefined;

/** The name in PancakeMD's set, or nothing when it has no such icon. */
export function newIcon(name: string): string | undefined {
	known ??= new Set(readFileSync(join(PACKAGE, "theme/icons.txt"), "utf8").split("\n").map((line) => line.split("\t")[0] ?? ""));
	const next = OTHER_ICONS[name] ?? name;
	return next !== "" && known.has(next) ? next : undefined;
}
