import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const EDIT: Record<string, (repo: string, branch: string, file: string) => string> = {
	github: (repo, branch, file) => `${repo}/edit/${branch}/${file}`,
	gitlab: (repo, branch, file) => `${repo}/-/edit/${branch}/${file}`,
	bitbucket: (repo, branch, file) => `${repo}/src/${branch}/${file}?mode=edit`,
	codeberg: (repo, branch, file) => `${repo}/_edit/${branch}/${file}`,
};

/** Where a file, or a folder, is shown. */
const SHOW: Record<string, (repo: string, branch: string, file: string) => string> = {
	github: (repo, branch, file) => `${repo}/blob/${branch}/${file}`,
	gitlab: (repo, branch, file) => `${repo}/-/blob/${branch}/${file}`,
	bitbucket: (repo, branch, file) => `${repo}/src/${branch}/${file}`,
	codeberg: (repo, branch, file) => `${repo}/src/branch/${branch}/${file}`,
};

/** Branch names that the usual hosts and CI services put in the environment, where a clone often has no default branch. */
const BRANCH_VARIABLES = ["CF_PAGES_BRANCH", "VERCEL_GIT_COMMIT_REF", "BRANCH", "CI_DEFAULT_BRANCH"];

/** The address to edit a page, with {path} for its file, taken from the git remote. Reads files only, so it costs no process. */
export function editPattern(contentDir: string): string | undefined {
	const git = findGit(contentDir);
	const web = git && onWeb(git);
	if (!web) {
		return undefined;
	}
	const { repo, host } = web;
	const folder = relative(git.root, contentDir).replaceAll("\\", "/");
	const file = folder ? `${folder}/{path}` : "{path}";
	return EDIT[host]?.(repo, defaultBranch(git), file);
}

export interface Repository {
	root: string;
	/** Name of the repository, when it has an address on the web. */
	name?: string;
	/** Address of any file or folder, with {path} for its path from the root. */
	web?: string;
}

/** The repository that a folder is in. Reads files only, so it costs no process. */
export function repositoryAround(folder: string): Repository | undefined {
	const git = findGit(folder);
	if (!git) {
		return undefined;
	}
	const web = onWeb(git);
	return { root: git.root, name: web && nameOf(web.repo), web: web && SHOW[web.host]?.(web.repo, defaultBranch(git), "{path}") };
}

export interface GithubRepository {
	root: string;
	owner: string;
	name: string;
	branch: string;
}

/** The repository at github.com that a folder is in. */
export function githubRepository(folder: string): GithubRepository | undefined {
	const git = findGit(folder);
	const [, owner, name] = /^https:\/\/github\.com\/([^/]+)\/([^/]+)$/.exec((git && onWeb(git)?.repo) ?? "") ?? [];
	return git && owner && name ? { root: git.root, owner, name, branch: defaultBranch(git) } : undefined;
}

/** The owner, when the repository only says that it holds documentation. */
function nameOf(repo: string): string | undefined {
	const [owner, name] = repo.split("/").slice(-2);
	return name && /^(?:docs?|documentation|website|site|wiki)$/i.test(name) ? owner : name;
}

function onWeb(git: Git): { repo: string; host: string } | undefined {
	const repo = webAddress(remoteUrl(read(join(git.shared, "config"))));
	const host = repo && Object.keys(EDIT).find((name) => new URL(repo).hostname.includes(name));
	return repo && host ? { repo, host } : undefined;
}

/** Turns git@host:owner/repo.git and https://token@host/owner/repo.git into https://host/owner/repo. */
export function webAddress(remote: string | undefined): string | undefined {
	const match = /^(?:(?:https?|ssh|git):\/\/)?(?:[^@/]+@)?([\w.-]+\.[a-z]+)(?::\d+(?=\/))?[:/](.+?)(?:\.git)?\/?$/.exec(remote ?? "");
	return match ? `https://${match[1]}/${match[2]}` : undefined;
}

interface Git {
	root: string;
	/** Where HEAD is: differs from `shared` in a worktree. */
	dir: string;
	shared: string;
}

function findGit(from: string): Git | undefined {
	for (let root = from; ; root = dirname(root)) {
		const dot = join(root, ".git");
		if (existsSync(dot)) {
			const dir = statSync(dot).isDirectory() ? dot : resolve(root, read(dot).replace(/^gitdir:\s*/, "").trim());
			const common = read(join(dir, "commondir")).trim();
			return { root, dir, shared: common ? resolve(dir, common) : dir };
		}
		if (dirname(root) === root) {
			return undefined;
		}
	}
}

function remoteUrl(config: string): string | undefined {
	return /\[remote "origin"\][^[]*?\n\s*url\s*=\s*(\S+)/.exec(config)?.[1];
}

function defaultBranch(git: Git): string {
	const branch = (file: string, prefix: string) => read(file).trim().split(`ref: ${prefix}/`)[1];
	return (
		branch(join(git.shared, "refs/remotes/origin/HEAD"), "refs/remotes/origin") ??
		BRANCH_VARIABLES.map((name) => process.env[name]).find(Boolean) ??
		"main"
	);
}

function read(file: string): string {
	return existsSync(file) ? readFileSync(file, "utf8") : "";
}
