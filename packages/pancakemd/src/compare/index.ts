import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type BuildOptions, type BuildReport, build } from "../build";
import { cacheFolder } from "../cache-folder";
import { type ResolvedConfig, loadConfig } from "../config";
import { escape } from "../jsx-runtime";
import { color, heading, info, plural } from "../log";
import { slashes } from "../paths";
import { ASSET_PREFIX } from "../publish/names";
import { PRINT_ROUTE } from "../publish/print";
import { findBlock } from "./blocks";
import { comparePage, textBlocks } from "./page";
import { STYLES } from "./styles";

type Change = "new" | "changed" | "moved" | "removed";

interface ChangedPage {
	route: string;
	title: string;
	change: Change;
	places: number;
	/** Where a page that moved was. */
	from?: string;
}

/** Each page has the list, so a very long one would make all pages heavy. */
const LISTED = 200;

/** With this part of its texts in common, a new page is an old one with another address. */
const MOVED = 0.6;

/** Builds the site with marks at everything that changed since a branch, tag or commit. */
export function buildComparison(ref: string): typeof build {
	return (root, options) => buildMarked(root, ref, options);
}

async function buildMarked(root: string, ref: string, options: BuildOptions = {}): Promise<BuildReport> {
	const { out: _, clean: _clean, profile: _profile, ...same } = options;
	const commit = commonCommit(root, ref);
	const before = join(cacheFolder((await loadConfig(root)).root), "before");
	try {
		await build(root, { ...same, out: before, at: commit, quiet: true });
		let changes: ChangedPage[] = [];
		const report = await build(root, {
			...options,
			adjust: (config) => {
				changes = markPages(config, before, ref);
			},
		});
		if (!options.quiet) {
			printChanges(changes, ref);
		}
		summarize(changes, ref);
		return report;
	} finally {
		rmSync(before, { recursive: true, force: true });
	}
}

/** Where the work of today left the other branch, so that what others changed there since does not count. */
function commonCommit(root: string, ref: string): string {
	const git = (...args: string[]) => {
		const { success, stdout } = Bun.spawnSync(["git", ...args], { cwd: root, stderr: "ignore" });
		return success ? stdout.toString().trim() : undefined;
	};
	const found = [ref, `origin/${ref}`].flatMap((name) => git("rev-parse", "--verify", "--quiet", "--end-of-options", `${name}^{commit}`) ?? [])[0];
	const common = found && git("merge-base", "HEAD", found);
	if (common) {
		return common;
	}
	if (git("rev-parse", "--show-toplevel") === undefined) {
		throw new Error("--compare reads the old pages from git, and this site is not in a git repository");
	}
	const isShallow = git("rev-parse", "--is-shallow-repository") === "true";
	throw new Error(
		isShallow
			? `--compare needs the history up to "${ref}", and git has only the last commits here. Use fetch-depth: 0 in GitHub Actions, or git fetch --unshallow`
			: `git has no branch, tag or commit "${ref}" that this work comes from. Get it with git fetch`,
	);
}

function markPages(config: ResolvedConfig, before: string, ref: string): ChangedPage[] {
	const old = pagesIn(before);
	const now = pagesIn(config.out);
	const gone = new Map([...old].filter(([route]) => !now.has(route)).map(([route, html]) => [route, new Set(textBlocks(html))]));
	const pages = new Map<string, string>();
	const changes: ChangedPage[] = [];
	for (const [route, html] of now) {
		const title = titleOf(html);
		const from = old.has(route) ? undefined : movedFrom(html, gone);
		if (from !== undefined) {
			gone.delete(from);
		}
		const was = old.get(from ?? route);
		const compared = was === undefined ? { html, places: 0 } : comparePage(was, html);
		pages.set(route, compared.html);
		if (was === undefined || from !== undefined || compared.places > 0) {
			changes.push({ route, title, places: compared.places, from, change: was === undefined ? "new" : from === undefined ? "changed" : "moved" });
		}
	}
	changes.push(...[...gone.keys()].map((route): ChangedPage => ({ route, title: titleOf(old.get(route) ?? ""), places: 0, change: "removed" })));
	changes.sort((a, b) => (a.route < b.route ? -1 : 1));
	const styles = `<style>${STYLES}${dots(changes, config.base)}</style>`;
	const list = listOf(changes, config.base);
	for (const [route, html] of pages) {
		const bar = barOf(changes.find((page) => page.route === route), changes, list, ref);
		const end = html.lastIndexOf("</body>");
		const text = `${html.slice(0, end)}${styles}${bar}${html.slice(end)}`.replace("</head>", '<meta name="robots" content="noindex"></head>');
		writeFileSync(join(config.out, route, "index.html"), text);
	}
	return changes;
}

/** Pages by route, such as "guide/start/". Pages that only send readers on have no text to compare. */
function pagesIn(out: string): Map<string, string> {
	const files = existsSync(out) ? [...new Bun.Glob("**/index.html").scanSync({ cwd: out })].sort() : [];
	return new Map(
		files
			.map((file) => slashes(file).slice(0, -"index.html".length))
			.filter((route) => !route.startsWith(`${ASSET_PREFIX}/`) && `/${route}` !== PRINT_ROUTE)
			.map((route): [string, string] => [route, readFileSync(join(out, route, "index.html"), "utf8")])
			.filter(([, html]) => html.includes("<main")),
	);
}

function movedFrom(html: string, gone: Map<string, Set<string>>): string | undefined {
	const texts = gone.size > 0 ? textBlocks(html) : [];
	const scores = [...gone].map(([route, old]) => ({ route, score: (2 * texts.filter((text) => old.has(text)).length) / (texts.length + old.size) }));
	const best = scores.sort((a, b) => b.score - a.score)[0];
	return best && best.score >= MOVED ? best.route : undefined;
}

function titleOf(html: string): string {
	const text = findBlock(html, "<h1")?.html ?? /<title>([^<]*)/.exec(html)?.[1] ?? "";
	return text.replace(/<svg[\s\S]*?<\/svg>|<[^>]*>/g, "").trim();
}

const LABELS: Record<Change, string> = { new: "New", changed: "Changed", moved: "Moved", removed: "Removed" };

function listOf(changes: ChangedPage[], base: string): string {
	const items = changes.slice(0, LISTED).map(({ route, title, change, places }) => {
		const name = change === "removed" ? `<s>${title}</s>` : `<a href="${escape(base + route)}">${title}</a>`;
		return `<li><span data-how="${change}">${LABELS[change]}</span>${name}${places > 0 ? ` <small>${plural(places, "place")}</small>` : ""}</li>`;
	});
	const more = changes.length > LISTED ? `<li>And ${changes.length - LISTED} more</li>` : "";
	return `<ul>${items.join("")}${more}</ul>`;
}

function barOf(page: ChangedPage | undefined, changes: ChangedPage[], list: string, ref: string): string {
	const here = page === undefined ? "No changes on this page" : page.change === "new" ? "This page is new" : page.places > 0 ? `<a href="#change-1">${plural(page.places, "change")} on this page</a>` : "This page moved";
	const all = changes.length === 0 ? "" : `<details><summary>${plural(changes.length, "page")}</summary>${list}</details>`;
	return `<aside class="pc-changes" lang="en" dir="ltr" aria-label="Changes"><p>${here}</p><small>Compared with ${escape(ref)}</small>${all}</aside>`;
}

/** A dot behind each page in the sidebar that is new or changed. */
function dots(changes: ChangedPage[], base: string): string {
	const links = changes.filter(({ change }) => change !== "removed").slice(0, LISTED).map(({ route }) => `[href=${JSON.stringify(base + route)}]`);
	return links.length > 0 ? `.pc-sidebar a:is(${links.join()})::after{content:"";flex:none;display:inline-block;inline-size:.4rem;block-size:.4rem;margin-inline-start:.5rem;border-radius:50%;background:var(--pc-success)}` : "";
}

/** How many changed pages the terminal shows. */
const SHOWN = 30;

function printChanges(changes: ChangedPage[], ref: string): void {
	if (changes.length === 0) {
		info(`No page changed since ${ref}\n`);
		return;
	}
	heading("Changes", `since ${ref}, marked on the pages`);
	const paint: Record<Change, (text: string) => string> = { new: color.green, changed: color.yellow, moved: color.accent, removed: color.red };
	for (const { route, change, places, from } of changes.slice(0, SHOWN)) {
		const more = [places > 0 && plural(places, "place"), from !== undefined && `was /${from}`].filter(Boolean).join(", ");
		console.log(`    ${paint[change](LABELS[change].padEnd(8))} /${route}${more ? color.dim(`  ${more}`) : ""}`);
	}
	if (changes.length > SHOWN) {
		console.log(color.dim(`    and ${changes.length - SHOWN} more`));
	}
	console.log("");
}

/** For the page of the workflow run on GitHub. */
function summarize(changes: ChangedPage[], ref: string): void {
	const file = process.env.GITHUB_STEP_SUMMARY;
	if (!file || changes.length === 0) {
		return;
	}
	const rows = changes.map(({ route, title, change, places }) => `| ${LABELS[change]} | ${title.replaceAll("|", "\\|")} | \`/${route}\` | ${places || ""} |`);
	appendFileSync(file, `### ${plural(changes.length, "page")} changed since ${ref}\n\n| | Page | Address | Places |\n|---|---|---|---|\n${rows.join("\n")}\n`);
}
