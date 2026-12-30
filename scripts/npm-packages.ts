import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { SCOPE, TARGETS, bunPackage, programName } from "./targets";

const root = join(import.meta.dir, "..");
const artifacts = process.argv[2] ?? join(root, "artifacts");
/** Only for this system, by its name in targets.ts. A release has all of them. */
const only = process.argv[3];
const packageFile = join(root, "packages/pancakemd/package.json");
const main = JSON.parse(readFileSync(packageFile, "utf8"));
const version: string = main.version;
const optional: Record<string, string> = { ...main.optionalDependencies };

/** The licences of the packages inside the engine, made by notices.ts. */
const NOTICES = "THIRD_PARTY.md";
const BUN_LICENSE = readFileSync(join(import.meta.dir, "bun-license.md"), "utf8");

for (const target of TARGETS.filter(({ name }) => only === undefined || name === only)) {
	const binary = join(artifacts, target.name, "pancakemd.node");
	const notices = join(artifacts, target.name, NOTICES);
	const missing = [binary, notices].find((file) => !existsSync(file));
	if (missing) {
		console.error(`missing ${missing}`);
		process.exit(1);
	}
	const name = `${SCOPE}/${target.name}`;
	const dir = join(root, "npm", target.name);
	mkdirSync(dir, { recursive: true });
	copyFileSync(binary, join(dir, "pancakemd.node"));
	copyFileSync(notices, join(dir, NOTICES));
	const program = programName(target.os);
	const hasProgram = existsSync(join(artifacts, target.name, program));
	if (hasProgram) {
		copyFileSync(join(artifacts, target.name, program), join(dir, program));
		// Files that went through GitHub Actions cannot be started any more.
		chmodSync(join(dir, program), 0o755);
		writeFileSync(join(dir, NOTICES), `${readFileSync(notices, "utf8").trimEnd()}\n\n${BUN_LICENSE}`);
		// Bun is in the program, which is half the size.
		delete optional[bunPackage(target)];
	}
	copyFileSync(join(root, "LICENSE"), join(dir, "LICENSE"));
	const manifest = {
		name,
		version,
		description: `PancakeMD's program and engine for ${target.name}`,
		license: `${main.license} AND MPL-2.0${hasProgram ? " AND LGPL-2.1-or-later" : ""}`,
		homepage: main.homepage,
		repository: main.repository,
		os: [target.os],
		cpu: [target.cpu],
		...(target.libc ? { libc: [target.libc] } : {}),
		main: "pancakemd.node",
		files: ["pancakemd.node", ...(hasProgram ? [program] : []), NOTICES],
	};
	writeFileSync(join(dir, "package.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
	optional[name] = version;
	console.log(`prepared ${name}@${version}`);
}

main.optionalDependencies = optional;
writeFileSync(packageFile, `${JSON.stringify(main, null, "\t")}\n`);
console.log(`${Object.keys(optional).length} optional dependencies in pancakemd@${version}`);
