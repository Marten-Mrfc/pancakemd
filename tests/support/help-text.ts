import { join } from "node:path";

const CLI = join(import.meta.dir, "../../packages/pancakemd/src/cli.ts");
const START = /^(?:Usage|Examples|Options)\b/;

/** What `--help` of a command says, without the version above it and the address below it. With colons, `::options` knows the titles. */
export function helpText(command: string): string {
	const { stdout } = Bun.spawnSync([process.execPath, CLI, command, "--help"], { env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: undefined, COLUMNS: "400" } });
	const lines = Bun.stripANSI(stdout.toString()).split("\n").map((line) => line.replace(/^ {2}/, "").replace(/^(?:Examples|Options)$/, "$&:").trimEnd());
	const from = lines.findIndex((line) => START.test(line));
	const to = lines.findIndex((line) => line.startsWith("For every command"));
	return `${lines.slice(from, to < 0 ? undefined : to).join("\n").trim()}\n`;
}
