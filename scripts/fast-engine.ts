import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { generate } from "../bench/site";

/**
 * Compiles the engine for a release: bun scripts/fast-engine.ts [--target <triple>]. The first version counts what it
 * does while it builds our own sites, and the compiler arranges the second one after that. Large sites build about 5%
 * faster with it. It runs the engine, so it only works for the system that it runs on. It leaves the engine where
 * `cargo build --release` does, for `scripts/copy-native.ts`.
 */
const ROOT = join(import.meta.dir, "..");
const ENGINE = join(ROOT, "packages/pancakemd/native/pancakemd.node");
const EXAMPLES = join(ROOT, "packages/pancakemd/examples");
const RECORD = join(ROOT, "target/record");
/** For what only takes time on a large site, such as putting the words of all pages together. */
const LARGE = join(RECORD, "site");
const PAGES = 1000;

const SITES = [join(ROOT, "docs"), join(ROOT, "examples/kitchen-sink"), ...readdirSync(EXAMPLES).map((name) => join(EXAMPLES, name)), LARGE];

function run(command: string[], env: Record<string, string> = {}): void {
	const { exitCode } = Bun.spawnSync(command, { cwd: ROOT, env: { ...process.env, ...env }, stdout: "inherit", stderr: "inherit" });
	if (exitCode !== 0) {
		throw new Error(`${command.join(" ")} failed`);
	}
}

function output(...command: string[]): string {
	return Bun.spawnSync(command, { cwd: ROOT }).stdout.toString().trim();
}

/** Comes with Rust as a part of its own. */
function merger(): string {
	const find = () => [...new Bun.Glob("lib/rustlib/*/bin/llvm-profdata*").scanSync({ cwd: output("rustc", "--print", "sysroot"), absolute: true })][0];
	const found = find();
	if (found) {
		return found;
	}
	run(["rustup", "component", "add", "llvm-tools"]);
	return find() ?? "llvm-profdata";
}

/** Builds a site twice, because most builds find something from before. */
async function train(site: string): Promise<void> {
	const { build } = await import("../packages/pancakemd/src/api");
	const scratch = mkdtempSync(join(tmpdir(), "pancakemd-record-"));
	const out = join(scratch, "out");
	await build(site, { out, quiet: true, clean: true });
	await build(site, { out, quiet: true });
	rmSync(scratch, { recursive: true });
	(require(ENGINE) as { writeRecord: () => void }).writeRecord();
}

const { values } = parseArgs({ options: { target: { type: "string" }, train: { type: "string" } } });
if (values.train) {
	await train(values.train);
	process.exit();
}
const target = values.target ? ["--target", values.target] : [];
const build = ["cargo", "build", "--release", "-p", "pancakemd-node", ...target];
const counts = join(RECORD, "counts");
const flags = process.env.RUSTFLAGS ?? "";
rmSync(counts, { recursive: true, force: true });
mkdirSync(counts, { recursive: true });
run(build, { CARGO_TARGET_DIR: RECORD, RUSTFLAGS: `${flags} -Cprofile-generate=${counts} --cfg pancakemd_record` });
const library = [...new Bun.Glob(`${values.target ? `${values.target}/` : ""}release/{lib,}pancakemd_node.{so,dylib,dll}`).scanSync({ cwd: RECORD, absolute: true })][0];
if (!library) {
	throw new Error(`There is no engine in ${RECORD}`);
}
rmSync(ENGINE, { force: true });
mkdirSync(join(ENGINE, ".."), { recursive: true });
cpSync(library, ENGINE);
generate(LARGE, PAGES);
for (const site of SITES) {
	run([process.execPath, import.meta.path, "--train", site], { LLVM_PROFILE_FILE: join(counts, "%p.profraw") });
}
rmSync(ENGINE);
const merged = join(RECORD, "engine.profdata");
run([merger(), "merge", "-o", merged, counts]);
// The crate with `writeRecord` differs between the two, and the compiler warns about every function in it.
run(build, { RUSTFLAGS: `${flags} -Cprofile-use=${merged} -Cllvm-args=-no-pgo-warn-mismatch` });
