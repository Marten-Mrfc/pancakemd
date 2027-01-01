import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../config";
import { DOCS } from "../docs-links";
import { linkedPath } from "../file-link";
import { VERSION, banner, color, heading, info, plural, report, success, tally, wrap } from "../log";
import { CODE } from "../package-dir";
import { displayPath } from "../paths";
import type { Diagnostic } from "../types";
import { check } from "./check";
import { printCopies, updateCopies } from "./copies";
import { type Manager, managerOf, release, upwards } from "./npm";

export interface UpgradeOptions {
	/** The version to go to. Default: the newest. */
	to?: string;
	/** Something else installed the new version already: do only what comes after that, from this version on. */
	from?: string;
	/** Also with changes that are not in git yet. */
	force?: boolean;
}

/** The problems of the site before the update, for the new version that takes over. */
const BEFORE = "PANCAKEMD_PROBLEMS_BEFORE";
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];

/** Installs the newest version and brings the site along. Returns the exit code. */
export async function upgrade(root: string, { to = "latest", from, force = false }: UpgradeOptions): Promise<number> {
	if (from !== undefined) {
		banner("upgrade", root);
		return finish(root, from.replace(/^v/, ""));
	}
	banner("upgrade", root);
	const project = findProject(root);
	if (!force && hasChanges(project.folder)) {
		throw new Error("There are changes here that are not in git yet. Commit them first, to see what the update changes and to undo it. Or add --force");
	}
	const { version } = await release(to.replace(/^v/, ""));
	const installed = installedIn(root);
	const current = installed?.version ?? project.lowest;
	if (installed?.version === version) {
		success(`PancakeMD ${version} is the ${to === "latest" ? "newest" : "version you have"}\n`);
		return finish(root, version);
	}
	if (to === "latest" && current && Bun.semver.order(version, current) < 0) {
		success(`You have PancakeMD ${current}, which is newer than ${version} on npm\n`);
		return 0;
	}
	info(`PancakeMD ${current ?? "?"} ${color.dim("→")} ${color.bold(version)}`);
	const before = installed && problemsNow(root, installed.folder);
	const manager = managerOf(project.folder);
	install(project, version, manager);
	success(`Installed with ${manager}, and changed ${linkedPath(project.file)}\n`);

	const next = installedIn(root);
	if (next?.version !== version) {
		throw new Error(`${manager} finished, but ${next ? `PancakeMD ${next.version}` : "no PancakeMD"} is in node_modules. Look at what it printed, or install ${version} yourself and run pancakemd upgrade --from ${current}`);
	}
	return handOver(root, next.folder, current ?? version, before);
}

interface Project {
	/** With the package.json that asks for PancakeMD. */
	folder: string;
	file: string;
	/** What it asks for, such as "^0.2.0". */
	wanted: string;
	/** The lowest version of that. */
	lowest?: string;
}

function findProject(root: string): Project {
	for (const folder of upwards(root)) {
		const file = join(folder, "package.json");
		const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
		const wanted = SECTIONS.map((section) => manifest[section]?.pancakemd).find((value) => typeof value === "string");
		if (wanted === undefined) {
			continue;
		}
		if (/^(?:workspace|link|file|portal|catalog|git\S*):|^\.{0,2}\//.test(wanted)) {
			throw new Error(`${displayPath(file)} takes PancakeMD from "${wanted}", so change the version there. After that, pancakemd upgrade --from <old version> does the rest`);
		}
		return { folder, file, wanted, lowest: /\d+\.\d+\.\d+(?:-[\w.]+)?/.exec(wanted)?.[0] };
	}
	throw new Error(`There is no package.json with pancakemd in ${displayPath(root)}. Without one, npx pancakemd@latest always runs the newest version`);
}

/** Only in a git repository, where looking back is possible at all. */
function hasChanges(folder: string): boolean {
	if (!Bun.which("git")) {
		return false;
	}
	const { stdout, exitCode } = Bun.spawnSync(["git", "status", "--porcelain", "--", "."], { cwd: folder, stderr: "ignore" });
	return exitCode === 0 && stdout.toString().trim() !== "";
}

function installedIn(root: string): { folder: string; version: string } | undefined {
	for (let folder = root; ; folder = join(folder, "..")) {
		const place = join(folder, "node_modules/pancakemd");
		const file = join(place, "package.json");
		if (existsSync(file)) {
			return { folder: place, version: JSON.parse(readFileSync(file, "utf8")).version };
		}
		if (folder === join(folder, "..")) {
			return undefined;
		}
	}
}

function install({ folder, file, wanted }: Project, version: string, manager: Manager): void {
	const before = readFileSync(file, "utf8");
	const sign = /^[~^]?(?=\d)/.exec(wanted)?.[0] ?? "^";
	const place = new RegExp(`("pancakemd"\\s*:\\s*)"${RegExp.escape(wanted)}"`);
	writeFileSync(file, before.replace(place, (_, name: string) => `${name}"${sign}${version}"`));
	info(color.dim(`${manager} install`));
	const command = Bun.which(manager) ?? manager;
	const result = Bun.spawnSync([command, "install"], { cwd: folder, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
	if (!result.success) {
		writeFileSync(file, before);
		const said = `${result.stdout}${result.stderr}`.trim().split("\n").slice(-12).join("\n    ");
		throw new Error(`${manager} install failed, and ${displayPath(file)} is as it was:\n\n    ${said}`);
	}
}

/** The start of an installed version. Node, when that is there, as in the scripts of a project. */
function starter(folder: string): string[] {
	return [Bun.which("node") ?? Bun.which("bun") ?? process.execPath, join(folder, "bin/pancakemd.cjs")];
}

function problemsNow(root: string, folder: string): Diagnostic[] | undefined {
	const { stdout } = Bun.spawnSync([...starter(folder), "check", "--json"], { cwd: root, stderr: "ignore" });
	try {
		return JSON.parse(stdout.toString()) as Diagnostic[];
	} catch {
		return undefined;
	}
}

/** The new version knows what changed in it. */
function handOver(root: string, folder: string, from: string, before: Diagnostic[] | undefined): number {
	const place = mkdtempSync(join(tmpdir(), "pancakemd-upgrade-"));
	const file = join(place, "problems.json");
	try {
		if (before) {
			writeFileSync(file, JSON.stringify(before));
		}
		const env = { ...process.env, PANCAKEMD_AGAIN: "1", ...(before ? { [BEFORE]: file } : {}) };
		return Bun.spawnSync([...starter(folder), "upgrade", "--from", from], { cwd: root, stdio: ["inherit", "inherit", "inherit"], env }).exitCode ?? 1;
	} finally {
		rmSync(place, { recursive: true, force: true });
	}
}

/** What the installed version does for a site that had an older one. */
async function finish(root: string, from: string): Promise<number> {
	if (!/^\d+\.\d+\.\d+/.test(from)) {
		throw new Error(`--from needs the version you had, such as 0.2.0, got "${from}"`);
	}
	if (Bun.semver.order(from, VERSION) < 0) {
		printNews(from);
	}
	const copies = await updateCopies(await loadConfig(root));
	if (copies.length > 0) {
		heading("Copies of default components");
		printCopies(copies);
	}
	const hasConflict = copies.some(({ result }) => result === "conflict");
	if (hasConflict) {
		console.log(`  ${color.yellow("▲")} ${wrap("Choose in those files first. Then pancakemd check tells whether the site is right", 4)}\n`);
		return 1;
	}
	const isNew = comparison(process.env[BEFORE]);
	const left = await check(root, { quiet: true, fix: true, renamesOnly: true, repaired: printRenames });
	const problems = left.filter(isNew);
	if (problems.length === 0) {
		success(left.length > 0 ? `Checked the site: nothing new. ${plural(left.length, "problem")} that it already had\n` : "Checked the site, no problems\n");
		return 0;
	}
	const isCompared = process.env[BEFORE] !== undefined;
	heading(isCompared ? `What PancakeMD ${from} did not report` : "Problems in the site");
	console.log("");
	report(problems, { contentDir: (await loadConfig(root)).content });
	const isBroken = problems.some(({ level }) => level === "error");
	const mark = isBroken ? color.red("✗") : color.yellow("▲");
	console.log(`  ${mark} ${wrap(`The site is on ${VERSION}, with ${tally(problems)} to look at. To go back, undo the changes in git and install again`, 4)}\n`);
	return isBroken ? 1 : 0;
}

function printRenames(count: number): void {
	success(`Changed ${plural(count, "old name")} to the new one\n`);
}

/** Lines move and pages come first or last, so a problem is the same when its file and message are. */
function comparison(file: string | undefined): (problem: Diagnostic) => boolean {
	if (!file || !existsSync(file)) {
		return () => true;
	}
	const key = ({ code, message }: Diagnostic) => `${code} ${message}`;
	const known = new Set((JSON.parse(readFileSync(file, "utf8")) as Diagnostic[]).map(key));
	return (problem) => !known.has(key(problem));
}

/** What a user must know comes first and whole. Of the rest, the number is enough. */
const IN_FULL = ["Removed", "Changed", "Deprecated", "Security"];

function printNews(from: string): void {
	const file = [join(CODE, "CHANGELOG.md"), join(CODE, "../../../CHANGELOG.md")].find((path) => existsSync(path));
	const news = file ? changesSince(readFileSync(file, "utf8"), from, VERSION) : new Map<string, string[]>();
	if (news.size > 0) {
		heading(`What changed since ${from}`);
		for (const kind of IN_FULL) {
			for (const text of news.get(kind) ?? []) {
				console.log(`    ${color.yellow(kind.padEnd(10))}  ${wrap(text, 16)}`);
			}
		}
		const rest = [["Added", "new feature"], ["Fixed", "fix"]].flatMap(([kind = "", word = ""]) => {
			const count = news.get(kind)?.length ?? 0;
			return count > 0 ? [`${count} ${word}${count === 1 ? "" : word === "fix" ? "es" : "s"}`] : [];
		});
		console.log(`    ${rest.length > 0 ? `${rest.join(" and ")}: ` : ""}${color.accent(`${DOCS}reference/changelog/`)}\n`);
	}
}

/** The items of a changelog between two versions, by kind. The newest come first. */
export function changesSince(text: string, from: string, to: string): Map<string, string[]> {
	const found = new Map<string, string[]>();
	for (const part of text.split(/^## /m).slice(1)) {
		const version = /^\[?v?(\d+\.\d+\.\d+[\w.-]*)/.exec(part)?.[1];
		if (!version || Bun.semver.order(version, from) <= 0 || Bun.semver.order(version, to) > 0) {
			continue;
		}
		for (const section of part.split(/^### /m).slice(1)) {
			const [kind = ""] = section.split("\n");
			const items = section.split(/^[-*] /m).slice(1).map(plain);
			found.set(kind.trim(), [...(found.get(kind.trim()) ?? []), ...items]);
		}
	}
	return found;
}

function plain(markdown: string): string {
	return markdown.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").replace(/^\[[^\]]+\]:.*$/gm, "").replace(/\s+/g, " ").trim();
}
