import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

interface LockedPackage {
	cpu?: string[];
	libc?: string[];
	[field: string]: unknown;
}

/** The packages for Linux, which end differently for systems with musl, such as Alpine. */
const FOR_LINUX = /(?:^|\/)node_modules\/(?:@pancakemd\/linux-|@oven\/bun-linux-)[\w-]+$/;
const NAME = "package-lock.json";

/**
 * npm 10 forgets to write down for which C library a package is. `npm ci` then downloads PancakeMD twice on every Linux,
 * for glibc and for musl. It does read that field, so adding it is enough. Newer versions of npm write the same.
 */
export function lockWithout(root: string): { file: string; repair: () => void } | undefined {
	const file = lockFile(root);
	const text = file && readFileSync(file, "utf8");
	// The file can be large, and this runs at every start.
	if (!text || !/node_modules\/@(?:pancakemd|oven)\/(?:bun-)?linux-/.test(text)) {
		return undefined;
	}
	const lock = parsed(text);
	const missing = Object.entries(lock?.packages ?? {}).filter(([path, { libc }]) => FOR_LINUX.test(path) && !libc);
	if (!lock?.packages || missing.length === 0) {
		return undefined;
	}
	const { packages } = lock;
	for (const [path, item] of missing) {
		packages[path] = withLibrary(item, path.endsWith("-musl") ? "musl" : "glibc");
	}
	const next = written(lock, text);
	return { file, repair: () => writeFileSync(file, next) };
}

/** Of this folder, or of the workspace around it. */
function lockFile(root: string): string | undefined {
	for (let folder = root; ; folder = dirname(folder)) {
		const file = join(folder, NAME);
		if (existsSync(file)) {
			return file;
		}
		if (existsSync(join(folder, ".git")) || dirname(folder) === folder || basename(folder) === "node_modules") {
			return undefined;
		}
	}
}

function parsed(text: string): { packages?: Record<string, LockedPackage> } | undefined {
	try {
		return JSON.parse(text);
	} catch {
		// A merge can leave marks in it, which is for the user to solve.
		return undefined;
	}
}

/** At the place where npm puts it. */
function withLibrary(item: LockedPackage, libc: string): LockedPackage {
	const fields = Object.entries(item);
	const after = fields.findIndex(([name]) => name === "cpu") + 1 || fields.length;
	return Object.fromEntries([...fields.slice(0, after), ["libc", [libc]], ...fields.slice(after)]);
}

/** With the indent and line ends that it had, so that git shows only what changed. */
function written(lock: object, before: string): string {
	const indent = /^\{\r?\n([ \t]+)/.exec(before)?.[1];
	const end = before.includes("\r\n") ? "\r\n" : "\n";
	const last = /\s*$/.exec(before)?.[0] ?? "";
	return JSON.stringify(lock, null, indent).replaceAll("\n", end) + last;
}
