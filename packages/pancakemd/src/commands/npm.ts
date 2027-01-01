import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** What npm tells about one version. */
interface Release {
	version: string;
	dist: { tarball: string };
}

const WAIT = 20_000;

/** npm and the others tell the programs they start which registry they use. */
function registry(): string {
	return (process.env.npm_config_registry || "https://registry.npmjs.org/").replace(/\/*$/, "/");
}

/** A version by its number, or by a name such as "latest". */
export async function release(version: string, wait = WAIT): Promise<Release> {
	const address = `${registry()}pancakemd/${version}`;
	const answer = await fetch(address, { signal: AbortSignal.timeout(wait) }).catch((error: Error) => {
		throw new Error(`${address} could not be reached: ${error.message}`);
	});
	if (!answer.ok) {
		throw new Error(answer.status === 404 ? `There is no PancakeMD ${version} on ${registry()}` : `${address} answers ${answer.status}`);
	}
	return (await answer.json()) as Release;
}

/** The components of a version as they were, by file name. */
export async function themeOf(version: string): Promise<Map<string, string>> {
	const { dist } = await release(version);
	const answer = await fetch(dist.tarball, { signal: AbortSignal.timeout(WAIT * 3) });
	if (!answer.ok) {
		throw new Error(`${dist.tarball} answers ${answer.status}`);
	}
	const files = await new Bun.Archive(await answer.bytes()).files("package/theme/*.{ts,tsx}");
	return new Map(await Promise.all([...files].map(async ([path, file]): Promise<[string, string]> => [path.slice("package/theme/".length), await file.text()])));
}

export type Manager = "npm" | "pnpm" | "yarn" | "bun";

const LOCKS: [string, Manager][] = [
	["bun.lock", "bun"],
	["bun.lockb", "bun"],
	["pnpm-lock.yaml", "pnpm"],
	["yarn.lock", "yarn"],
	["package-lock.json", "npm"],
];

/** The package manager of a project, from its lock file or its package.json, here or in the workspace around it. */
export function managerOf(root: string): Manager {
	for (const folder of upwards(root)) {
		const lock = LOCKS.find(([file]) => existsSync(join(folder, file)));
		const named = /"packageManager"\s*:\s*"(npm|pnpm|yarn|bun)@/.exec(readIfExists(join(folder, "package.json")))?.[1];
		if (lock || named) {
			return lock?.[1] ?? (named as Manager);
		}
	}
	return "npm";
}

/** This folder and those around it, up to the one of the repository. */
export function upwards(root: string): string[] {
	const folders = [root];
	for (let folder = root; !existsSync(join(folder, ".git")) && dirname(folder) !== folder; ) {
		folder = dirname(folder);
		folders.push(folder);
	}
	return folders;
}

function readIfExists(file: string): string {
	return existsSync(file) ? readFileSync(file, "utf8") : "";
}
