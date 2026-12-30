import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Taken, run } from "./process";
import { FAST, SLOW } from "./registry";
import { type Site, WORK, remove } from "./sites";

const LIMIT = 600_000;
const LOCKS = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock"];

export type Manager = "npm" | "pnpm" | "yarn" | "bun";
export const MANAGERS: Manager[] = ["npm", "pnpm", "yarn", "bun"];

export const registry = (slow: boolean) => `http://localhost:${slow ? SLOW : FAST}/`;
const isPython = (site: Site) => existsSync(join(site.root, "requirements.txt"));
const cacheOf = (site: Site) => join(WORK, "caches", site.name);

interface How {
	slow: boolean;
	/** With a lock file, as after a clone of a project. */
	locked: boolean;
}

function command(manager: Manager, site: Site, { slow, locked }: How): string[] {
	const from = registry(slow);
	const cache = cacheOf(site);
	const tools = join(WORK, "managers/node_modules/.bin");
	return {
		npm: ["npm", locked ? "ci" : "install", "--no-audit", "--no-fund", "--registry", from, "--cache", cache],
		pnpm: [join(tools, "pnpm"), "install", locked ? "--frozen-lockfile" : "--no-frozen-lockfile", "--registry", from, "--store-dir", cache, `--config.cache-dir=${cache}-lists`],
		yarn: ["node", join(WORK, "managers/node_modules/@yarnpkg/cli-dist/bin/yarn.js"), "install", ...(locked ? ["--immutable"] : ["--no-immutable"])],
		bun: [join(tools, "bun"), "install", ...(locked ? ["--frozen-lockfile"] : []), "--registry", from, "--cache-dir", cache],
	}[manager];
}

/** Yarn and pnpm have no options for these on the command line. */
function settings(manager: Manager, site: Site, slow: boolean): void {
	remove(site.root, [".yarnrc.yml", "pnpm-workspace.yaml", ".yarn"]);
	if (manager === "yarn") {
		const lines = [`npmRegistryServer: "${registry(slow)}"`, 'unsafeHttpWhitelist: ["localhost"]', "nodeLinker: node-modules", `globalFolder: "${cacheOf(site)}"`, "enableTelemetry: false", "npmMinimalAgeGate: 0"];
		writeFileSync(join(site.root, ".yarnrc.yml"), `${lines.join("\n")}\n`);
	}
	if (manager === "pnpm") {
		writeFileSync(join(site.root, "pnpm-workspace.yaml"), "minimumReleaseAge: 0\nstrictDepBuilds: false\n");
	}
}

export function forgetDownloads(site: Site): void {
	remove(cacheOf(site), [""]);
	rmSync(`${cacheOf(site)}-lists`, { recursive: true, force: true });
}

export async function install(site: Site, how: How, manager: Manager = "npm"): Promise<Taken> {
	remove(site.root, ["node_modules", ".venv", ...(how.locked ? [] : LOCKS)]);
	if (isPython(site)) {
		const env = { ...site.env, UV_CACHE_DIR: cacheOf(site), VIRTUAL_ENV: join(site.root, ".venv") };
		const made = await run(["uv", "venv", "--quiet", ".venv"], site.root, env, LIMIT);
		const filled = await run(["uv", "pip", "install", "--quiet", "--requirement", "requirements.txt", "--default-index", `${registry(how.slow)}simple/`], site.root, env, LIMIT);
		return { time: made.time + filled.time, cpu: made.cpu + filled.cpu };
	}
	settings(manager, site, how.slow);
	return run(command(manager, site, how), site.root, site.env, LIMIT);
}

/** What `pancakemd dev` does to the lock file of npm 10, which misses for which C library a package is. */
export async function repair(site: Site): Promise<void> {
	await run(["node_modules/.bin/pancakemd", "doctor", "--fix"], site.root, site.env, LIMIT).catch(() => undefined);
}

/** Before a session. Nothing here is measured. */
export async function prepare(site: Site): Promise<void> {
	if (existsSync(join(site.root, "node_modules")) || existsSync(join(site.root, ".venv"))) {
		return;
	}
	await install(site, { slow: false, locked: false });
}
