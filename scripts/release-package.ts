import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SCOPE, TARGETS, machineCodeIn } from "./targets";

/**
 * Packs PancakeMD with the engines for every system in one file, for a release on GitHub. It installs without anything of
 * ours on npm: bun scripts/release-package.ts <artifacts> <folder for the file>
 */
const root = join(import.meta.dir, "..");
const [artifacts = join(root, "artifacts"), target = root] = process.argv.slice(2);
const source = join(root, "packages/pancakemd");
const stage = join(mkdtempSync(join(tmpdir(), "pancakemd-release-")), "pancakemd");
const main = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));
const file = `pancakemd-${main.version}.tgz`;

mkdirSync(join(stage, "native"), { recursive: true });
for (const entry of main.files.filter((entry: string) => !["native", "compiled"].includes(entry))) {
	cpSync(join(source, entry), join(stage, entry), { recursive: true });
}
for (const { name } of TARGETS) {
	for (const [from, to] of [["pancakemd.node", `${name}.node`], ["THIRD_PARTY.md", `${name}.THIRD_PARTY.md`]] as const) {
		const path = join(artifacts, name, from);
		if (!existsSync(path)) {
			console.error(`missing ${path}`);
			process.exit(1);
		}
		copyFileSync(path, join(stage, "native", to));
	}
	for (const program of machineCodeIn(join(artifacts, name))) {
		copyFileSync(join(artifacts, name, program), join(stage, "native", `${name}-${program}`));
	}
}
if (!Bun.spawnSync(["bun", join(import.meta.dir, "compile.ts"), stage], { stdout: "inherit", stderr: "inherit" }).success) {
	process.exit(1);
}
const thirdParty = join(stage, "THIRD_PARTY.md");
writeFileSync(
	thirdParty,
	readFileSync(thirdParty, "utf8")
		.replace(`in a package of its own, \`${SCOPE}/<system>\``, "for each system, in `native/`")
		.replace("`THIRD_PARTY.md` in that package has", "`<system>.THIRD_PARTY.md` beside it has"),
);
const repository = main.repository.url.replace(/^git\+|\.git$/g, "");
const manifest = {
	...main,
	scripts: undefined,
	license: `${main.license} AND MPL-2.0`,
	optionalDependencies: Object.fromEntries(Object.entries(main.optionalDependencies).filter(([name]) => !name.startsWith(SCOPE))),
	installFrom: `${repository}/releases/download/v${main.version}/${file}`,
};
writeFileSync(join(stage, "package.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
mkdirSync(target, { recursive: true });
const result = Bun.spawnSync(["npm", "pack", "--silent", "--pack-destination", resolve(target)], { cwd: stage, stderr: "inherit" });
if (!result.success) {
	process.exit(1);
}
console.log(`packed ${join(target, file)}`);
