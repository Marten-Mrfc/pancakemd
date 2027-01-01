import { accessSync, constants, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { NoContentError } from "../content";
import { ProblemError, diagnosticText } from "../diagnostics";
import { loadSharp } from "../images";
import { linkedFolder, linkedPath } from "../file-link";
import { lockWithout } from "../lock-file";
import { INSTALL_FROM, VERSION, banner, color, plural, success, wrap } from "../log";
import { isMachineCode, isWholeProgram } from "../machine-code";
import { nativePackage } from "../native";
import { openEngine } from "../engine";
import { PACKAGE } from "../package-dir";
import { displayPath, slashes } from "../paths";
import { copiesIn } from "./copies";
import { release } from "./npm";

interface Finding {
	name: string;
	state: string;
	/** What to do about it. Without this, all is well. */
	fix?: string;
	/** PancakeMD does not work until this is fixed. */
	stops?: boolean;
	/** Does what `fix` says, and returns what it did. */
	repair?: () => string;
}

/** Looks at everything PancakeMD needs from the computer and the project. Returns whether it can run. */
export async function doctor(root: string, isFix = false): Promise<boolean> {
	banner("doctor", root);
	if (isFix) {
		const repaired = (await examine(root)).filter(({ repair }) => repair).map((finding) => finding.repair?.() ?? "");
		repaired.forEach(success);
		console.log(repaired.length > 0 ? "" : `  ${color.dim("There is nothing here that PancakeMD can repair itself")}\n`);
	}
	const findings = await examine(root);
	const width = Math.max(...findings.map(({ name }) => name.length));
	for (const { name, state, fix, stops } of findings) {
		const mark = fix === undefined ? color.green("✓") : stops ? color.red("✗") : color.yellow("▲");
		console.log(`  ${mark} ${color.bold(name.padEnd(width))}  ${wrap(state, width + 6)}`);
		if (fix) {
			const fixIndent = " ".repeat(width + 8);
			console.log(`${" ".repeat(width + 6)}${color.dim("╰")} ${wrap(fix, width + 8, fixIndent)}`);
		}
	}
	const wrong = findings.filter(({ fix }) => fix !== undefined).length;
	console.log("");
	if (wrong === 0) {
		success("No problems found\n");
	} else {
		console.log(`  ${color.yellow("▲")} ${plural(wrong, "thing")} to look at`);
		const able = findings.filter(({ repair }) => repair).length;
		console.log(able > 0 ? `    Run ${color.accent("pancakemd doctor --fix")} to repair ${able === wrong ? (able === 1 ? "it" : "all of them") : `${able} of them`}\n` : "");
	}
	return !findings.some(({ stops }) => stops);
}

async function examine(root: string): Promise<Finding[]> {
	const read = await readProject(root);
	return [versions(), ...(await newest()), engine(read.config), read.finding, ...(read.config ? await project(read.config) : [])];
}

function versions(): Finding {
	const own = isWholeProgram ? "inside it" : process.execPath.includes(join("@oven", "bun-")) ? "that came with it" : `at ${process.execPath}`;
	const state = `PancakeMD ${VERSION}, Bun ${Bun.version} ${own}${isMachineCode ? ", as machine code" : ""}, ${process.platform} ${process.arch}`;
	return Bun.semver.satisfies(Bun.version, ">=1.4.0") ? { name: "Versions", state } : { name: "Versions", state, fix: "PancakeMD needs Bun 1.4 or newer. Run bun upgrade, or start it with npx pancakemd to use the one that came with it" };
}

/** Nothing without a connection, which most of PancakeMD does not need. */
async function newest(): Promise<Finding[]> {
	const found = await release("latest", 3000).catch(() => undefined);
	if (!found) {
		return [];
	}
	const isBehind = Bun.semver.order(VERSION, found.version) < 0;
	return [isBehind ? { name: "Update", state: `PancakeMD ${found.version} is out`, fix: "Run npx pancakemd@latest upgrade" } : { name: "Update", state: "this is the newest version" }];
}

function engine(config: ResolvedConfig | undefined): Finding {
	const isLocal = existsSync(join(PACKAGE, "native/pancakemd.node"));
	const from = isLocal ? "built on this computer" : INSTALL_FROM ? "from the release on GitHub" : nativePackage();
	try {
		if (config) {
			openEngine(config, { images: false, drafts: true });
		}
		return { name: "Engine", state: from };
	} catch (error) {
		return { name: "Engine", state: (error as Error).message.split(". ")[0] ?? "", fix: `Install again with optional packages, so that ${nativePackage()} is there`, stops: true };
	}
}

async function readProject(root: string): Promise<{ config?: ResolvedConfig; finding: Finding }> {
	const name = "Config";
	try {
		const config = await loadConfig(root);
		const [problem] = config.problems;
		const state = config.file ? linkedPath(config.file) : "none, which is fine";
		return { config, finding: problem ? { name, state, fix: diagnosticText({ ...problem, file: undefined, line: undefined }) } : { name, state } };
	} catch (error) {
		const fix = error instanceof ProblemError ? error.diagnostics.map(diagnosticText).join("; ") : (error as Error).message;
		const hint = error instanceof NoContentError ? "Add content/index.md, or start with pancakemd new" : fix;
		return { finding: { name, state: error instanceof NoContentError ? "no pages yet" : "cannot be used", fix: hint, stops: true } };
	}
}

async function project(config: ResolvedConfig): Promise<Finding[]> {
	return [
		{ name: "Pages", state: `from ${linkedFolder(config.content)}` },
		await images(config),
		output(config),
		port(config),
		...history(config),
		...ignored(config),
		...locked(config),
		...types(config),
		...copies(config),
	];
}

async function images({ images: isOn, root }: ResolvedConfig): Promise<Finding> {
	if (!isOn) {
		return { name: "Images", state: "conversion is off in the config" };
	}
	const hasSharp = (await loadSharp(root)) !== undefined;
	return { name: "Images", state: `can be converted to WebP${hasSharp ? ", with sharp for rare ones" : ""}` };
}

function locked({ root }: ResolvedConfig): Finding[] {
	const lock = lockWithout(root);
	if (!lock) {
		return [];
	}
	const file = linkedPath(lock.file);
	const repair = () => {
		lock.repair();
		return `Added for which Linux each package is to ${file}`;
	};
	return [{ name: "Lock file", state: "makes npm download PancakeMD twice on Linux", fix: `Install with npm 11 or newer, or add the missing "libc" to ${file}`, repair }];
}

function output({ out }: ResolvedConfig): Finding {
	const existing = existsSync(out) ? out : dirname(out);
	try {
		accessSync(existing, constants.W_OK);
		return { name: "Output", state: linkedFolder(out) };
	} catch {
		return { name: "Output", state: `${displayPath(out)} cannot be written`, fix: `Change the rights of ${displayPath(existing)}, or build with --out`, stops: true };
	}
}

function port({ port: wanted }: ResolvedConfig): Finding {
	try {
		Bun.serve({ port: wanted, hostname: "localhost", fetch: () => new Response() }).stop(true);
		return { name: "Port", state: `${wanted} is free` };
	} catch {
		return { name: "Port", state: `${wanted} is in use, so dev takes the next free one` };
	}
}

/** A shallow clone, as in most build services, gives every page the date of the last commit. */
function history({ content, lastUpdated }: ResolvedConfig): Finding[] {
	if (!lastUpdated || !Bun.which("git")) {
		return [];
	}
	const answer = Bun.spawnSync(["git", "rev-parse", "--is-shallow-repository"], { cwd: content, stderr: "ignore" }).stdout.toString().trim();
	if (answer === "") {
		return [{ name: "Dates", state: "none, because this is not a git repository" }];
	}
	const fix = "Fetch the whole history, with fetch-depth: 0 in GitHub Actions or git fetch --unshallow";
	const repair = () => {
		const { success: isDone, stderr } = Bun.spawnSync(["git", "fetch", "--unshallow", "--quiet"], { cwd: content, stderr: "pipe" });
		if (!isDone) {
			throw new Error(`git could not fetch the history: ${stderr.toString().trim()}`);
		}
		return "Fetched the whole git history";
	};
	return [answer === "true" ? { name: "Dates", state: "wrong, because git has only the last commits here", fix, repair } : { name: "Dates", state: "from git" }];
}

/** What install and build make does not belong in git. */
function ignored({ root, out, cloudflare }: ResolvedConfig): Finding[] {
	const isOwn = existsSync(join(root, "package.json")) && existsSync(join(root, ".git"));
	const folder = slashes(relative(root, out));
	if (!isOwn || !Bun.which("git") || folder.startsWith("..") || isAbsolute(folder)) {
		return [];
	}
	const missing = ["node_modules", folder, ...(cloudflare ? [".wrangler"] : [])].filter((name) => Bun.spawnSync(["git", "check-ignore", "-q", `${name}/`], { cwd: root }).exitCode === 1);
	if (missing.length === 0) {
		return [{ name: "Git", state: "leaves out what install and build make" }];
	}
	const file = join(root, ".gitignore");
	const names = missing.join(" and ");
	const repair = () => {
		const before = existsSync(file) ? readFileSync(file, "utf8") : "";
		writeFileSync(file, `${before}${before && !before.endsWith("\n") ? "\n" : ""}${missing.map((name) => `${name}/\n`).join("")}`);
		return `Added ${names} to ${linkedPath(file)}`;
	};
	return [{ name: "Git", state: `would also keep ${names}`, fix: `Add ${names} to .gitignore`, repair }];
}

function types({ components, root }: ResolvedConfig): Finding[] {
	const hasOwn = existsSync(components) && readdirSync(components).some((file) => /\.tsx?$/.test(file));
	if (!hasOwn || existsSync(join(root, "tsconfig.json"))) {
		return [];
	}
	const file = join(root, "tsconfig.json");
	const repair = () => {
		writeFileSync(file, '{\n\t"extends": "pancakemd/tsconfig"\n}\n');
		return `Made ${linkedPath(file)}`;
	};
	return [{ name: "Editor", state: "does not know the types for your components", fix: 'Add a tsconfig.json with { "extends": "pancakemd/tsconfig" }', repair }];
}

/** Full copies of default components, which do not follow the defaults. */
function copies(config: ResolvedConfig): Finding[] {
	const all = copiesIn(config);
	if (all.length === 0) {
		return [];
	}
	const old = all.filter(({ isFresh, original }) => !isFresh && original).map(({ name }) => name);
	const fix = "Run pancakemd eject --update, which keeps your own changes";
	return [old.length > 0 ? { name: "Copies", state: `the default changed after you copied ${old.join(", ")}`, fix } : { name: "Copies", state: "are like the defaults of this version, with your changes" }];
}
