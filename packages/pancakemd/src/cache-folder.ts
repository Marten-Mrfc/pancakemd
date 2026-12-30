import { existsSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";

/** Where work is kept between builds. A project without packages gets nothing new in its folder. */
export function cacheFolder(root: string): string {
	const packages = join(root, "node_modules");
	return existsSync(packages) ? join(packages, ".cache/pancakemd") : join(tmpdir(), `pancakemd-${userInfo().uid}`, Bun.hash(root).toString(36));
}
