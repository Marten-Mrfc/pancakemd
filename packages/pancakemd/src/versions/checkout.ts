import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, posix, relative } from "node:path";
import { cacheFolder } from "../cache-folder";
import type { ResolvedConfig } from "../config";
import type { EngineOptions } from "../native";
import { variableSources } from "../variable-sources";
import type { ResolvedVersion } from "./resolve";

export interface Checkout {
	/** Content folder of the version. */
	content: string;
	variables: string;
	history: NonNullable<EngineOptions["history"]>;
	/** Fetches files outside the content folder, such as code that a page shows. Says whether any was new. */
	restore(files: string[]): boolean;
}

/**
 * Writes the content of a tag, branch or commit to the cache, without touching the working folder or the git index.
 * A commit never changes, so this happens once per commit.
 */
export function checkoutVersion(config: ResolvedConfig, version: ResolvedVersion): Checkout {
	const { label, ref = "" } = version;
	const top = git(config.root, ["rev-parse", "--show-toplevel"])?.trim();
	if (!top) {
		throw new Error(`Version "${label}" comes from git, but ${config.root} is not in a git repository.`);
	}
	const commit = findCommit(top, ref);
	if (!commit) {
		const shallow = git(top, ["rev-parse", "--is-shallow-repository"])?.trim() === "true";
		const hint = shallow
			? "This clone has only the newest commits. In a GitHub workflow, give actions/checkout the option fetch-depth: 0."
			: 'Check "ref" in "versions", or fetch it first with git fetch --tags.';
		throw new Error(`Version "${label}": git has no tag, branch or commit "${ref}". ${hint}`);
	}
	const prefix = git(config.root, ["rev-parse", "--show-prefix"])?.trim() ?? "";
	const inRepository = (path: string) => posix.normalize(prefix + relative(config.root, path).replaceAll("\\", "/"));
	const content = inRepository(version.content ? join(config.root, version.content) : config.content);
	const variables = inRepository(config.variables);
	const cache = versionCache(config);
	const folder = join(cache, commit);
	const target = join(folder, content);
	if (!existsSync(target)) {
		writeFiles(top, commit, [content, variables], folder);
		const sources = variableSources(join(folder, variables)).map((file) => posix.join(posix.dirname(variables), file)).filter((file) => !file.startsWith("../"));
		if (sources.length > 0) {
			writeFiles(top, commit, sources, folder);
		}
	}
	if (!existsSync(target)) {
		rmSync(folder, { recursive: true, force: true });
		throw new Error(`Version "${label}" has no folder ${content} at ${ref}. If it had another name then, add content: "<folder>" to this version.`);
	}
	return {
		content: target,
		variables: join(folder, variables),
		history: { dir: top, path: content, commit },
		restore: (files) => {
			const wanted = files.map((file) => posix.normalize(posix.join(content, file))).filter((file) => !file.startsWith(".."));
			const missing = wanted.filter((file) => !existsSync(join(folder, file)));
			if (missing.length === 0) {
				return false;
			}
			writeFiles(top, commit, missing, folder);
			return missing.some((file) => existsSync(join(folder, file)));
		},
	};
}

/** Removes the cached content of commits that no version uses any more. */
export function pruneCheckouts(config: ResolvedConfig, used: Checkout[]): void {
	const cache = versionCache(config);
	const commits = new Set(used.map(({ history }) => history.commit));
	for (const name of existsSync(cache) ? readdirSync(cache) : []) {
		if (!commits.has(name)) {
			rmSync(join(cache, name), { recursive: true, force: true });
		}
	}
}

function versionCache(config: ResolvedConfig): string {
	return join(cacheFolder(config.root), "versions");
}

function findCommit(top: string, ref: string): string | undefined {
	for (const name of [ref, `origin/${ref}`]) {
		const commit = git(top, ["rev-parse", "--verify", "--quiet", "--end-of-options", `${name}^{commit}`])?.trim();
		if (commit) {
			return commit;
		}
	}
	return undefined;
}

/** Git writes the files itself, so line endings and large file storage work as in a normal checkout. */
function writeFiles(top: string, commit: string, paths: string[], folder: string): void {
	const work = `${folder}.${process.pid}.tmp`;
	mkdirSync(work, { recursive: true });
	const env = { GIT_INDEX_FILE: join(work, "index") };
	try {
		git(top, ["read-tree", commit], { env });
		const files = git(top, ["--literal-pathspecs", "ls-files", "-z", "--", ...paths], { env }) ?? "";
		git(top, ["checkout-index", "-z", "--stdin", `--prefix=${join(work, "files")}/`], { env, input: files });
		if (!existsSync(folder) && existsSync(join(work, "files"))) {
			renameSync(join(work, "files"), folder);
			return;
		}
		for (const file of files.split("\0").filter((name) => name && existsSync(join(work, "files", name)))) {
			mkdirSync(dirname(join(folder, file)), { recursive: true });
			renameSync(join(work, "files", file), join(folder, file));
		}
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

function git(cwd: string, args: string[], options: { env?: Record<string, string>; input?: string } = {}): string | undefined {
	const result = Bun.spawnSync(["git", ...args], {
		cwd,
		env: { ...process.env, ...options.env },
		stdin: options.input === undefined ? undefined : Buffer.from(options.input),
		stdout: "pipe",
		stderr: "pipe",
	});
	return result.success ? result.stdout.toString() : undefined;
}
