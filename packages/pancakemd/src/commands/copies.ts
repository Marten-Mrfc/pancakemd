import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ResolvedConfig } from "../config";
import { linkedPath } from "../file-link";
import { color, fail, info, success, wrap } from "../log";
import { COPIED, copy, fingerprint, originsOf } from "./eject";
import { themeOf } from "./npm";

export interface Copy {
	/** Such as "Footer.tsx". */
	name: string;
	/** In the project. */
	file: string;
	version: string;
	/** The default has not changed since. */
	isFresh: boolean;
	/** The default it was copied from, when this version still has it. */
	original?: { dir: string; path: string; file: string };
	mark: string;
}

/** The full copies of default components in a project. Files that wrap a default follow it by themselves. */
export function copiesIn(config: ResolvedConfig): Copy[] {
	if (!existsSync(config.components)) {
		return [];
	}
	const origins = originsOf(config);
	return readdirSync(config.components).flatMap((name): Copy[] => {
		const file = join(config.components, name);
		const [, version, mark] = (/\.(?:tsx|client\.ts)$/.test(name) && COPIED.exec(readFileSync(file, "utf8"))) || [];
		if (!version || !mark) {
			return [];
		}
		const origin = origins.find(({ dir }) => existsSync(join(dir, name)));
		const original = origin && { ...origin, file: join(origin.dir, name) };
		return [{ name, file, version, mark, original, isFresh: original !== undefined && fingerprint(readFileSync(original.file, "utf8")) === mark }];
	});
}

export interface Merged extends Copy {
	/** `conflict`: both changed the same lines, and the file has marks there. `left`: the file did not change. */
	result: "merged" | "conflict" | "left";
	/** Why a file was left as it is. */
	reason?: string;
}

/** Takes what changed in the defaults into the copies of a project, and keeps what was changed in those. */
export async function updateCopies(config: ResolvedConfig, names: string[] = []): Promise<Merged[]> {
	const wanted = names.map((name) => name.toLowerCase());
	const copies = copiesIn(config).filter(({ name, isFresh }) => !isFresh && (wanted.length === 0 || wanted.includes(name.replace(/\..*/, "").toLowerCase())));
	const themes = new Map<string, Promise<Map<string, string>>>();
	const themeAt = (version: string) => themes.getOrInsertComputed(version, themeOf);
	const done: Merged[] = [];
	for (const item of copies) {
		done.push(await update(item, themeAt));
	}
	return done;
}

async function update(item: Copy, themeAt: (version: string) => Promise<Map<string, string>>): Promise<Merged> {
	const left = (reason: string): Merged => ({ ...item, result: "left", reason });
	const { original, name, version, mark, file } = item;
	if (!original) {
		return left("PancakeMD no longer has this component, so yours is on its own now");
	}
	if (original.path !== "pancakemd/theme") {
		return left(`It comes from ${original.path}, whose older versions PancakeMD cannot get. Compare them with pancakemd eject --diff`);
	}
	if (!Bun.which("git")) {
		return left("git does the merging, and it is not installed");
	}
	let theme: Map<string, string>;
	try {
		theme = await themeAt(version);
	} catch (error) {
		return left((error as Error).message);
	}
	const before = theme.get(name);
	if (before === undefined || fingerprint(before) !== mark) {
		return left(`The version on npm of PancakeMD ${version} has another ${name}, so there is nothing to compare with`);
	}
	const folder = mkdtempSync(join(tmpdir(), "pancakemd-merge-"));
	try {
		const write = (to: string, text: string) => {
			writeFileSync(join(folder, to), text);
			return join(folder, to);
		};
		for (const [path, text] of theme) {
			write(path, text);
		}
		const now = copy(original.file, original);
		const [stamp = ""] = now.split("\n");
		const own = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
		const parts = [own, copy(join(folder, name), { ...original, dir: folder }), now].map((text, i) => write(`${i}`, text.slice(text.indexOf("\n") + 1)));
		const labels = ["yours", `PancakeMD ${version}`, "the new default"].flatMap((label) => ["-L", label]);
		const merge = Bun.spawnSync(["git", "merge-file", "-p", "--diff3", ...labels, ...parts], { stderr: "pipe" });
		if (merge.exitCode === null || merge.exitCode > 127) {
			return left(`git could not merge it: ${merge.stderr.toString().trim()}`);
		}
		writeFileSync(file, `${stamp}\n${merge.stdout.toString()}`);
		return { ...item, result: merge.exitCode === 0 ? "merged" : "conflict" };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

export function printCopies(copies: Merged[]): void {
	for (const { file, result, reason, version } of copies) {
		const path = linkedPath(file);
		if (result === "merged") {
			success(`${path} ${color.dim(`has the changes in the default since ${version}, and yours`)}`);
		} else if (result === "conflict") {
			fail(`${path}: you and the new default changed the same lines. Choose between them at the marks <<<<<<< and >>>>>>>`);
		} else {
			info(`${path} ${color.dim("stays as it is.")} ${wrap(reason ?? "", 4)}`);
		}
	}
	console.log("");
}
