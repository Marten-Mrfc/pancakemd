import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ResolvedConfig } from "./config";
import type { Diagnostic } from "./types";

const FOLDER = "data";
const FILE = /^([^/._][^/]*)\.(ya?ml|json)$/;

/** Whether a path in the content folder holds data for components, such as `data/prices.yml`. */
export function isDataFile(path: string): boolean {
	return path.startsWith(`${FOLDER}/`) && FILE.test(path.slice(FOLDER.length + 1));
}

/** Everything in `content/data`, by file name. */
export function loadData(config: Pick<ResolvedConfig, "content">): { data: Record<string, unknown>; problems: Diagnostic[] } {
	const folder = join(config.content, FOLDER);
	const data: Record<string, unknown> = {};
	const problems: Diagnostic[] = [];
	for (const name of existsSync(folder) ? readdirSync(folder).sort() : []) {
		const [, key, type] = FILE.exec(name) ?? [];
		if (!key) {
			continue;
		}
		const file = join(folder, name);
		const report = (code: string, message: string) => problems.push({ level: "error", code, message, file });
		if (key in data) {
			report("data/duplicate", `there is another file called ${key} in ${FOLDER}`);
		}
		try {
			const text = readFileSync(file, "utf8");
			data[key] = type === "json" ? JSON.parse(text) : Bun.YAML.parse(text);
		} catch (error) {
			report("data/broken", `the file could not be read: ${error instanceof Error ? error.message : error}`);
		}
	}
	return { data, problems };
}
