import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { ResolvedConfig } from "./config";
import type { PageCache } from "./native";
import { displayPath } from "./paths";
import { ASSET_PREFIX } from "./publish/names";

/** Files that say nothing about what a folder is for. */
const NOTHING = new Set([".gitkeep", ".DS_Store"]);

/** A build starts by emptying its output folder, so that folder may hold nothing but an earlier build. */
export function checkOutFolder({ out, root, content, components, variables, styles, packages, file }: ResolvedConfig): void {
	const refuse = (reason: string) => {
		throw new Error(`Refusing to build into ${displayPath(out)}: ${reason}`);
	};
	if (contains(out, root)) {
		refuse("it would delete the project");
	}
	const sources = [content, components, variables, ...styles, ...packages.map((item) => item.folder), ...(file ? [file] : [])];
	const lost = sources.find((path) => existsSync(path) && contains(out, path));
	if (lost) {
		refuse(`it would delete ${displayPath(lost)}`);
	}
	const inside = existsSync(out) ? readdirSync(out).filter((name) => !NOTHING.has(name)) : [];
	if (inside.includes(".git")) {
		refuse("it is a git repository. Build into another folder and copy the files");
	}
	if (inside.length > 0 && !inside.includes(ASSET_PREFIX)) {
		refuse("it has files that PancakeMD did not make. Empty the folder, or choose another one with --out");
	}
}

/**
 * Empties the folder, apart from files of the last build that may stay. It is marked as ours, so that a build that stops
 * halfway does not get in the way of the next. Gives how many pages there are.
 */
export async function clearOutFolder(out: string, cache: PageCache): Promise<number> {
	const left = await cache.sweep();
	mkdirSync(join(out, ASSET_PREFIX), { recursive: true });
	return left;
}

/** Puts files in the output folder, unless the last build left them there. */
export class OutFolder {
	constructor(
		private readonly root: string,
		private readonly cache: PageCache,
	) {}

	async copy(target: string, source: string): Promise<void> {
		const { size, mtimeNs, ctimeNs, ino } = statSync(source, { bigint: true });
		if (!this.isThere(target, [source, size, mtimeNs, ctimeNs, ino].join("\0"))) {
			await Bun.write(target, Bun.file(source));
		}
	}

	async write(target: string, content: string | Uint8Array<ArrayBuffer>): Promise<void> {
		if (!this.isThere(target, Bun.hash.xxHash3(content).toString(36))) {
			await Bun.write(target, content);
		}
	}

	private isThere(target: string, key: string): boolean {
		return this.cache.claim(relative(this.root, target).replaceAll(sep, "/"), key);
	}
}

function contains(folder: string, path: string): boolean {
	const isInside = (outer: string, inner: string) => `${inner}${sep}`.startsWith(outer.endsWith(sep) ? outer : `${outer}${sep}`);
	return isInside(folder, path) || (existsSync(folder) && existsSync(path) && isInside(realpathSync(folder), realpathSync(path)));
}
