#!/usr/bin/env bun
/**
 * Runs commands and keeps what they print, with its colours, for the pages of the documentation that show it.
 * Needed when the output of a command changes: `bun tests/terminal-output.ts`
 */
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { helpText } from "./support/help-text";

const ROOT = join(import.meta.dir, "..");
const PACKAGE = join(ROOT, "packages/pancakemd");
const OUT = join(ROOT, "docs/content/_terminal");
const CLI = join(PACKAGE, "src/cli.ts");

/** A small site with one mistake of each kind that the documentation tells about. */
const LANTERN = {
	"package.json": '{ "name": "lantern" }\n',
	"content/index.md": "---\ntitle: Lantern\ndescripton: Light that follows your day.\n---\n\nStart with [the install page](./guide/instal.md).\n",
	"content/guide/install.md": "# Install\n\n:::tpi\nOne command is enough.\n:::\n\nRead [what it needs](./schedules.md#requirements) first.\n",
	"content/guide/schedules.md": "# Schedules\n\n#### At sunset\n\nLamps go on when it gets dark.\n",
};

/** A page whose code gives something else since somebody changed it. */
const COUNTING = `# Count your lamps

\`\`\`js run
const lamps = ["porch", "garden", "attic"];
console.log(\`\${lamps.length} lamps\`);
\`\`\`

:::output
\`\`\`text
2 lamps
\`\`\`
:::
`;
/** The commands whose options the reference shows as it prints them. */
const COMMANDS = ["dev", "build", "preview", "check", "search", "test", "upgrade", "eject", "indexnow", "move", "add"];

const work = mkdtempSync(join(tmpdir(), "terminal-"));
const lantern = join(work, "lantern");
for (const [path, text] of Object.entries(LANTERN)) {
	mkdirSync(dirname(join(lantern, path)), { recursive: true });
	writeFileSync(join(lantern, path), text);
}
const library = join(work, "kettle-docs");
cpSync(join(PACKAGE, "examples/library"), library, { recursive: true });
mkdirSync(join(library, "node_modules"));
symlinkSync(PACKAGE, join(library, "node_modules/pancakemd"), "junction");

const { CI: _ci, GITHUB_ACTIONS: _actions, NO_COLOR: _color, ...own } = process.env;
const env = { ...own, FORCE_COLOR: "1", FORCE_HYPERLINK: "0", TERM: "xterm-256color" };

/** Without the pancake at the top, which takes three lines and says nothing new, and without the folder of this run. */
function save(name: string, text: string): void {
	const lines = text.replaceAll("\r", "").replaceAll(`${work}/`, "").split("\n");
	const start = lines.findIndex((line) => line.includes("PancakeMD"));
	const body = lines.slice(start + 2).join("\n").replace(/^\s*\n/, "").trimEnd();
	writeFileSync(join(OUT, `${name}.ansi`), `${body}\n`);
	console.log(`${body}\n`);
}

function run(name: string, cwd: string, ...args: string[]): void {
	const { stdout } = Bun.spawnSync(["sh", "-c", 'exec "$@" 2>&1', "sh", process.execPath, CLI, ...args], { cwd, env: { ...env, COLUMNS: "84" } });
	save(name, stdout.toString());
}

/** What a command shows until somebody presses a key, which needs a real terminal. */
async function runUntil(name: string, cwd: string, args: string[], text: string, key: string): Promise<void> {
	let screen = "";
	const decoder = new TextDecoder();
	const dev = Bun.spawn([process.execPath, CLI, ...args], {
		cwd,
		env,
		terminal: { cols: 84, rows: 40, data: (_terminal, data) => void (screen += decoder.decode(data, { stream: true })) },
	});
	for (let i = 0; i < 200 && !screen.includes(text); i++) {
		await Bun.sleep(25);
	}
	const shown = screen;
	dev.terminal?.write(key);
	await dev.exited;
	save(name, shown.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[(?:\?\d+[hl]|\d*J)/g, ""));
}

mkdirSync(OUT, { recursive: true });
run("check", lantern, "check");
run("fix", lantern, "check", "--fix");
run("build", library, "build");
const counting = join(work, "counting");
mkdirSync(join(counting, "content"), { recursive: true });
writeFileSync(join(counting, "package.json"), '{ "name": "lantern" }\n');
writeFileSync(join(counting, "content/count.md"), COUNTING);
run("test", counting, "test");
run("sizes", library, "build", "--sizes");
await runUntil("dev", library, ["dev"], "quit", "q");
await runUntil("add", lantern, ["add"], "Esc stop", "\x1b");
for (const command of COMMANDS) {
	writeFileSync(join(OUT, `help-${command}.txt`), helpText(command));
}
rmSync(work, { recursive: true, force: true });
