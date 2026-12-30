import { relative, sep } from "node:path";

/** A path as people write it in links and configs, also on Windows. */
export function slashes(path: string): string {
	return sep === "/" ? path : path.replaceAll(sep, "/");
}

export function displayPath(path: string): string {
	const local = relative(process.cwd(), path);
	if (!local) {
		return ".";
	}
	return slashes(local.startsWith("..") ? path : local);
}

export class MissingBuildError extends Error {
	constructor(readonly out: string) {
		super(`no build found in ${displayPath(out)}`);
	}
}
