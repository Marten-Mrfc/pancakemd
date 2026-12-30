import { existsSync, realpathSync } from "node:fs";
import { sep } from "node:path";
import type { ResolvedConfig } from "../config";
import { findEditor } from "../editors";

export interface FilePosition {
	file: string;
	line?: number;
	column?: number;
}

/** Opens a file of this site in the user's editor. Returns false when there is no editor to open it with. */
export function openInEditor({ file, line = 1, column = 1 }: FilePosition, config: ResolvedConfig): boolean {
	if (!existsSync(file) || ![config.root, config.theme].some((dir) => isInside(realpathSync(file), realpathSync(dir)))) {
		return false;
	}
	const editor = findEditor();
	if (!editor) {
		return false;
	}
	const position = [line, column].map((value) => (Number.isInteger(value) && value > 0 ? value : 1)) as [number, number];
	Bun.spawn([editor.path, ...editor.args(file, ...position)], { stdout: "ignore", stderr: "ignore" }).unref();
	return true;
}

function isInside(file: string, dir: string): boolean {
	return file.startsWith(dir + sep);
}
