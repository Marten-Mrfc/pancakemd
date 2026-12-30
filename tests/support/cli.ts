import { readdirSync } from "node:fs";
import { join } from "node:path";
import { programName } from "../../scripts/targets";

const COMPILED = join(import.meta.dirname, "../../packages/pancakemd/compiled");

/**
 * What starts a command. With PANCAKEMD_COMPILED the tests run on what `bun scripts/compile.ts` made, which is what the
 * published package starts: `1` for the JavaScript, `machine-code` for what `--machine-code` made in the same folder, and
 * `program` for what `--program` made there.
 */
export const START: string[] = start();
export const [BUN = "bun", ...ARGS] = START;

function start(): string[] {
	const bun = process.versions.bun ? process.execPath : "bun";
	const kind = process.env.PANCAKEMD_COMPILED;
	if (kind === "machine-code" || kind === "program") {
		process.env.PANCAKEMD_CODE = COMPILED;
	}
	if (kind === "program") {
		return [join(COMPILED, programName(process.platform))];
	}
	if (kind === "machine-code") {
		const program = readdirSync(COMPILED).find((file) => file.endsWith(".aot"));
		return [bun, "--aot-program-file", join(COMPILED, program ?? "")];
	}
	return [bun, join(COMPILED, kind ? "cli.js" : "../src/cli.ts")];
}
