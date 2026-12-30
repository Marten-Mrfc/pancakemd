import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCOPE, TARGETS, type Target, programName } from "../../scripts/targets";
import { WORK } from "./sites";

/**
 * Packs the PancakeMD of this checkout as a release does, for this system only, and gives it to the registry of the
 * comparison: bun bench/compare/pack.ts. Compile the engine first, with bun scripts/fast-engine.ts as releases do.
 * The packages for other systems are stand-ins, because npm reads the list of every one of them. The one for the other
 * C library has all files of this system: npm 10 also downloads it when a project has a lock file.
 * Also fetches what the other sessions need: the package managers, and the documentation of npm.
 */
const ROOT = join(import.meta.dir, "../..");
const OWN = join(WORK, "registry/own");
const MANIFEST = join(ROOT, "packages/pancakemd/package.json");
const PINNED = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).packageManager.split("@")[1] as string;

function run(command: string[], cwd = ROOT): string {
	const result = Bun.spawnSync(command, { cwd, stderr: "inherit" });
	if (!result.success) {
		throw new Error(`${command.join(" ")} failed`);
	}
	return result.stdout.toString().trim();
}

if (Bun.version !== PINNED) {
	throw new Error(`Machine code needs Bun ${PINNED}, this is ${Bun.version}`);
}
const report = process.report.getReport() as { header?: { glibcVersionRuntime?: string } };
const libc = process.platform === "linux" ? (report.header?.glibcVersionRuntime === undefined ? "musl" : "glibc") : undefined;
const target = TARGETS.find(({ os, cpu, libc: wanted }) => os === process.platform && cpu === process.arch && (wanted === undefined || wanted === libc)) ?? TARGETS[0];
if (!target) {
	throw new Error("There is no PancakeMD for this system");
}
const artifacts = join(WORK, "artifacts");
const folder = join(artifacts, target.name);
for (const old of [folder, OWN]) {
	rmSync(old, { recursive: true, force: true });
	mkdirSync(old, { recursive: true });
}
const bun = process.execPath;
run([bun, "scripts/copy-native.ts", "--out", join(folder, "pancakemd.node")]);
run([bun, "scripts/notices.ts", target.triple, join(folder, "THIRD_PARTY.md")]);
run([bun, "scripts/compile.ts", "--program", folder]);
if (!existsSync(join(folder, programName(target.os)))) {
	throw new Error("scripts/compile.ts made no program");
}

/** Its folder with a package that says it is for `other`. */
function standIn(other: Target, own: Target): string {
	const to = join(ROOT, "npm", other.name);
	const from = join(ROOT, "npm", own.name);
	rmSync(to, { recursive: true, force: true });
	mkdirSync(to, { recursive: true });
	if (other.os === own.os && other.cpu === own.cpu) {
		cpSync(from, to, { recursive: true });
	}
	const { libc: _, ...manifest } = JSON.parse(readFileSync(join(from, "package.json"), "utf8"));
	const changed = { ...manifest, name: `${SCOPE}/${other.name}`, os: [other.os], cpu: [other.cpu], ...(other.libc ? { libc: [other.libc] } : {}) };
	writeFileSync(join(to, "package.json"), JSON.stringify(changed));
	return to;
}

const manifest = readFileSync(MANIFEST, "utf8");
try {
	run([bun, "scripts/npm-packages.ts", artifacts, target.name]);
	const others = TARGETS.filter((other) => other !== target);
	const main = JSON.parse(readFileSync(MANIFEST, "utf8"));
	main.optionalDependencies = Object.fromEntries(TARGETS.map(({ name }) => [`${SCOPE}/${name}`, main.version]));
	writeFileSync(MANIFEST, `${JSON.stringify(main, null, "\t")}\n`);
	run(["npm", "pack", "--silent", "--pack-destination", OWN, `./npm/${target.name}`, ...others.map((other) => standIn(other, target)), "./packages/pancakemd"]);
} finally {
	writeFileSync(MANIFEST, manifest);
}
rmSync(join(WORK, "pancakemd"), { recursive: true, force: true });
rmSync(join(WORK, "pancakemd-copies-pictures"), { recursive: true, force: true });
rmSync(join(WORK, "pancakemd-again"), { recursive: true, force: true });

const managers = join(WORK, "managers");
mkdirSync(managers, { recursive: true });
cpSync(join(import.meta.dir, "managers.json"), join(managers, "package.json"));
run(["npm", "install", "--silent", "--no-audit", "--no-fund"], managers);
const real = join(WORK, "real");
mkdirSync(real, { recursive: true });
run(["tar", "xzf", run(["npm", "pack", "--silent", "npm@12.2.3"], real)], real);

const commit = run(["git", "rev-parse", "--short", "HEAD"]);
writeFileSync(join(OWN, "packed.json"), `${JSON.stringify({ commit, target: target.name })}\n`);
console.log(`packed PancakeMD ${commit} for ${target.name}`);
