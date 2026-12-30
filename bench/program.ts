import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

/**
 * The command that starts PancakeMD as an installed package does: Node reads `bin/pancakemd.cjs`, which starts the machine
 * code. In the repository that file always runs the sources, so this makes a package folder beside it.
 */
export function pancakemd(tree: string): string[] {
	const source = join(tree, "packages/pancakemd");
	const compiled = join(source, "compiled");
	if (!existsSync(compiled)) {
		return [process.execPath, join(source, "src/cli.ts")];
	}
	const installed = join(tree, "bench/.installed/pancakemd");
	rmSync(installed, { recursive: true, force: true });
	mkdirSync(installed, { recursive: true });
	for (const name of readdirSync(source)) {
		// Node looks for the other files from the real place of this one.
		name === "bin" ? cpSync(join(source, name), join(installed, name), { recursive: true }) : symlinkSync(join(source, name), join(installed, name));
	}
	return ["node", join(installed, "bin/pancakemd.cjs")];
}

/** The commands that make what the published package has. Older versions have less of it. */
export function compileCommands(tree: string): string[][] {
	const script = join(tree, "scripts/compile.ts");
	if (!existsSync(script)) {
		return [];
	}
	const all = [process.execPath, script];
	const hasMachineCode = readFileSync(script, "utf8").includes("--machine-code");
	return hasMachineCode ? [all, [...all, "--machine-code", join(tree, "packages/pancakemd/compiled")]] : [all];
}
