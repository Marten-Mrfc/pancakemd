import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import type { ResolvedConfig } from "../config";
import type { LoadedEdition } from "../editions";
import { slashes } from "../paths";
import type { Diagnostic, Page } from "../types";

/** Git takes this many files at a time, because Windows limits the length of a command. */
const AT_ONCE = 200;
const DAY = 24 * 60 * 60 * 1000;
const MARKDOWN = /\.(md|mdx|markdown)$/i;

/** Pages that fell behind the code they show or the page they translate, and pages that a language does not have. */
export function outdatedPages(config: ResolvedConfig, editions: LoadedEdition[]): Diagnostic[] {
	const git = openGit(config.content);
	return editions.flatMap((edition) => {
		const pages = edition.engine.pages().map((json) => JSON.parse(json) as Page).filter(({ origin, blog }) => !origin && !blog);
		return [...codeProblems(edition, pages, git), ...translationProblems(edition, pages, git)];
	});
}

function codeProblems({ engine, config, folder }: LoadedEdition, pages: Page[], git: Git): Diagnostic[] {
	const uses = pages
		.filter(({ fallback }) => !fallback)
		.map((page) => ({ page, files: engine.usedFiles(page.source).filter((file) => !MARKDOWN.test(file)) }))
		.filter(({ files }) => files.length > 0);
	const pathOf = (file: string) => resolve(config.content, file);
	const dates = git.dates(uses.flatMap(({ page, files }) => [page.source, ...files].map(pathOf)));
	return uses.flatMap(({ page, files }) => {
		const read = Math.max(dates.get(pathOf(page.source)) ?? Number.POSITIVE_INFINITY, reviewed(page));
		return files
			.filter((file) => (dates.get(pathOf(file)) ?? 0) > read && isShownChanged(pathOf(page.source), pathOf(file), read, config.content, git))
			.map((file): Diagnostic => ({
				level: "warning",
				code: "page/code-changed",
				message: `${slashes(relative(git.root, pathOf(file)))} changed after this page, which shows a part of it`,
				file: folder + page.source,
				near: posix.basename(file),
				hint: `Read the text around it. Is it still right? Then write reviewed: ${today()} in the frontmatter`,
			}));
	});
}

const SHOWN = /\b(?:file|from)=["']?([^"'\s{}#]+)(?:#([^"'\s{}]+))?/g;

/** Whether the part of a file that a page shows is different from what it was. Most changes in a large file are elsewhere. */
function isShownChanged(page: string, file: string, read: number, content: string, git: Git): boolean {
	const shown = [...readFileSync(page, "utf8").matchAll(SHOWN)].filter(([, path = ""]) => (path.startsWith("/") ? join(content, path) : resolve(dirname(page), path)) === file);
	const parts = shown.map(([, , part]) => part);
	const old = parts.length > 0 && parts.every(Boolean) ? git.before(file, read) : undefined;
	if (old === undefined) {
		return true;
	}
	const now = readFileSync(file, "utf8");
	return parts.some((part = "") => {
		const text = partOf(now, part);
		return text === undefined || text !== partOf(old, part);
	});
}

/** Lines by number, a region, or a type by name. Undefined when it is something else. */
export function partOf(text: string, part: string): string | undefined {
	const lines = text.split(/\r?\n/);
	const [, first, last] = /^L?(\d+)(?:-L?(\d+))?$/.exec(part) ?? [];
	if (first) {
		return lines.slice(Number(first) - 1, Number(last ?? first)).join("\n");
	}
	const name = RegExp.escape(part);
	const open = lines.findIndex((line) => new RegExp(`(?:\\bregion\\b|ANCHOR:|\\[start:)\\s*${name}(?![\\w.-])`).test(line));
	if (open >= 0) {
		const length = lines.slice(open + 1).findIndex((line) => /\bend ?region\b|ANCHOR_END:|\[end:/i.test(line) && (line.includes(part) || !/region\s+[\w.-]/i.test(line)));
		return length < 0 ? undefined : lines.slice(open + 1, open + 1 + length).join("\n");
	}
	const start = lines.findIndex((line) => new RegExp(`\\b(?:interface|type|class|enum|struct|record)\\s+${name}(?![\\w$])`).test(line));
	if (start < 0) {
		return undefined;
	}
	const indent = (line: string) => line.length - line.trimStart().length;
	const length = lines.slice(start + 1).findIndex((line) => line.trim() && indent(line) <= indent(lines[start] ?? ""));
	return lines.slice(start, length < 0 ? undefined : start + 1 + length).join("\n").trimEnd();
}

function translationProblems({ config, language, folder, original }: LoadedEdition, pages: Page[], git: Git): Diagnostic[] {
	if (!original) {
		return [];
	}
	const pathOf = (page: Page) => resolve(config.content, page.source);
	const behind = pages.filter(({ fallback, lastUpdated, originalUpdated }) => !fallback && lastUpdated && originalUpdated && originalUpdated > lastUpdated);
	const missing = pages.filter(({ fallback, draft }) => fallback && !draft);
	return [
		...behind
			.filter((page) => !git.isChanged(pathOf(page)))
			.map((page): Diagnostic => ({
				level: "warning",
				code: "translation/outdated",
				message: `${page.source} changed after its translation`,
				file: folder + page.source,
				hint: `Bring it up to date. Is it still right? Then write reviewed: ${today()} in the frontmatter`,
			})),
		...missing.map((page): Diagnostic => ({
			level: "warning",
			code: "translation/missing",
			message: `there is no ${language.label} version of this page`,
			file: page.source,
			hint: `Translate it in ${folder}${page.source}`,
		})),
	];
}

/** The end of the day that the writer last read the page. */
function reviewed({ frontmatter }: Page): number {
	const day = String(frontmatter.reviewed ?? "");
	return /^\d{4}-\d\d-\d\d$/.test(day) ? (Date.parse(day) || 0) + DAY : 0;
}

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

interface Git {
	root: string;
	/** When each file was last changed. A change without a commit is made now. */
	dates(files: string[]): Map<string, number>;
	isChanged(file: string): boolean;
	/** The text of a file as it was at a moment. */
	before(file: string, time: number): string | undefined;
}

/** The way from a folder up to the top of its git repository, or undefined when it is in none. */
export function wayUp(dir: string): string | undefined {
	return Bun.which("git") && existsSync(dir) ? run(dir, ["rev-parse", "--show-cdup"]) : undefined;
}

function openGit(dir: string): Git {
	const up = wayUp(dir);
	if (up === undefined) {
		throw new Error("--outdated compares dates from git, and this site is not in a git repository");
	}
	if (run(dir, ["rev-parse", "--is-shallow-repository"])?.trim() === "true") {
		throw new Error("--outdated needs the whole git history, and git has only the last commits here. Use fetch-depth: 0 in GitHub Actions, or git fetch --unshallow");
	}
	const root = resolve(dir, up.trim() || ".");
	const status = run(root, ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"]) ?? "";
	const changed = new Set(status.split("\0").map((line) => resolve(root, line.slice(3))));
	const isChanged = (file: string) => changed.has(file);
	const dates = (files: string[]) => {
		const found = new Map<string, number>();
		const unique = [...new Set(files)].filter((file) => !slashes(relative(root, file)).startsWith("../"));
		for (let i = 0; i < unique.length; i += AT_ONCE) {
			const paths = unique.slice(i, i + AT_ONCE).map((file) => slashes(relative(root, file)));
			readLog(run(root, ["--literal-pathspecs", "-c", "core.quotePath=false", "log", "--no-merges", "--no-renames", "--no-show-signature", "--name-only", "--format=%x00%ct", "--", ...paths]) ?? "", root, found);
		}
		unique.filter(isChanged).forEach((file) => found.set(file, Date.now()));
		return found;
	};
	const before = (file: string, time: number) => {
		const path = slashes(relative(root, file));
		const commit = run(root, ["--literal-pathspecs", "log", "-1", `--before=${new Date(time).toISOString()}`, "--format=%H", "--", path])?.trim();
		return commit && run(root, ["show", `${commit}:${path}`]);
	};
	return { root, dates, isChanged, before };
}

/** Commits stand from new to old, so the first one with a file is its last change. Dates of a rebase can be out of order. */
function readLog(log: string, root: string, found: Map<string, number>): void {
	for (const commit of log.split("\0").slice(1)) {
		const [seconds, ...files] = commit.split("\n").filter(Boolean);
		for (const file of files.map((name) => resolve(root, name))) {
			found.set(file, Math.max(found.get(file) ?? 0, Number(seconds) * 1000));
		}
	}
}

function run(cwd: string, args: string[]): string | undefined {
	const { success, stdout } = Bun.spawnSync(["git", ...args], { cwd, stderr: "ignore" });
	return success ? stdout.toString() : undefined;
}
