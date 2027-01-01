import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, relative, resolve, sep } from "node:path";
import { type RunBlock, session, trimmed } from "./test-blocks";

export interface Runner {
	/** The folder with pages, where a path of a file that begins with `/` starts. */
	content: string;
	/** The folder of the project, whose packages and tools the code can use. */
	root: string;
	/** An empty folder that the blocks of one page share. */
	folder: string;
	/** Commands from the config, by language. */
	own: Record<string, string>;
	/** In milliseconds. */
	timeout: number;
	/** Programs that the page started. */
	started: number[];
	/** The page, for the place of a mistake. */
	page: string;
}

export interface Result {
	/** Undefined when it did what it had to do. */
	failure?: string;
	/** What it printed, without the mistakes when there is a program for that. */
	printed: string[];
	/** What each command of a terminal session printed. */
	parts?: string[][];
	/** What it printed about a mistake. */
	details: string[];
}

interface Language {
	/** Programs that run it, the best one first, with what comes before the file. */
	programs: string[][];
	extension: string;
}

const SCRIPT: string[][] = [["bun", "run"], ["node"], ["deno", "run", "-A"]];
const SHELL: string[][] = [["bash", "-e"], ["sh", "-e"]];
const LANGUAGES: Record<string, Language> = {
	js: { programs: SCRIPT, extension: "js" },
	mjs: { programs: SCRIPT, extension: "mjs" },
	cjs: { programs: SCRIPT, extension: "cjs" },
	ts: { programs: SCRIPT, extension: "ts" },
	jsx: { programs: [["bun", "run"]], extension: "jsx" },
	tsx: { programs: [["bun", "run"]], extension: "tsx" },
	py: { programs: [["python3"], ["python"], ["py"]], extension: "py" },
	rb: { programs: [["ruby"]], extension: "rb" },
	php: { programs: [["php"]], extension: "php" },
	go: { programs: [["go", "run"]], extension: "go" },
	pl: { programs: [["perl"]], extension: "pl" },
	lua: { programs: [["lua"]], extension: "lua" },
	r: { programs: [["Rscript"]], extension: "R" },
	ex: { programs: [["elixir"]], extension: "exs" },
	sh: { programs: SHELL, extension: "sh" },
	zsh: { programs: [["zsh", "-e"]], extension: "zsh" },
	fish: { programs: [["fish"]], extension: "fish" },
	ps1: { programs: [["pwsh", "-NoProfile", "-File"], ["powershell", "-NoProfile", "-File"]], extension: "ps1" },
};
const SAME: Record<string, string> = {
	javascript: "js",
	typescript: "ts",
	mts: "ts",
	cts: "ts",
	python: "py",
	ruby: "rb",
	golang: "go",
	perl: "pl",
	elixir: "ex",
	bash: "sh",
	shell: "sh",
	console: "sh",
	shellsession: "sh",
	npm: "sh",
	powershell: "ps1",
	pwsh: "ps1",
};
/** Files for the code of other blocks. They do not run. */
const DATA = /^(?:json[c5]?|ya?ml|toml|ini|env|csv|txt|text|html|css|xml|sql|md|markdown)?$/;
/** What runs now, and what programs left running, such as a server for the next block. On Windows only programs themselves. */
const running = new Set<number>();
const HAS_GROUPS = process.platform !== "win32";
const MARK = "pancakemd-command-done";

/** Runs one block. `index` tells it from the others on the page. */
export async function runBlock(block: RunBlock, index: number, runner: Runner): Promise<Result> {
	const name = SAME[block.lang] ?? block.lang;
	const own = runner.own[block.lang] ?? runner.own[name];
	const language = Object.hasOwn(LANGUAGES, name) ? LANGUAGES[name] : undefined;
	if (!own && !language && !DATA.test(name)) {
		return failed(`there is no way to run ${block.lang}. Say how with code.run in the config`);
	}
	if (!own && !language) {
		if (!block.title) {
			return failed(`${block.lang || "text"} does not run. Give the block a title, and it is saved under that name for the other blocks`);
		}
		const saved = save(block.title, block.code.join("\n"), runner);
		return saved ? { printed: [], details: [] } : failed(`${block.title} is outside of the folder for this page`);
	}
	const command = own ? own.match(/"[^"]*"|'[^']*'|\S+/g)?.map((part) => part.replace(/^(["'])(.*)\1$/, "$2")) : language?.programs.find(([program = ""]) => Bun.which(program));
	if (!command) {
		const names = language?.programs.map(([program]) => program).join(" or ");
		return failed(`running ${block.lang} needs ${names}, which is not on this computer`);
	}
	const extension = language?.extension ?? name;
	const steps = name === "sh" && !own && !block.file ? session(block.code) : undefined;
	if (steps) {
		const script = [...steps.setup, ...steps.commands.flatMap(({ text }) => [text, `echo; echo "${MARK}"`])].join("\n");
		const file = save(`block-${index}.sh`, script, runner) as string;
		const result = await start([...command, file], { ...runner, isMerged: true }, block);
		const parts = splitAt(result.printed, MARK);
		const broken = steps.commands[parts.length - 1]?.text;
		return { ...result, parts, failure: result.failure && broken ? `${result.failure} at "${broken}"` : result.failure };
	}
	const path = block.file ? writtenFile(block.file, runner) : save(block.title ?? `block-${index}.${extension}`, sourceOf(block, name), runner);
	if (!path) {
		return failed(`${block.title} is outside of the folder for this page`);
	}
	const args = command.some((part) => part.includes("{file}")) ? command.map((part) => part.replaceAll("{file}", path)) : [...command, path];
	return start(args, { ...runner, isMerged: name === "sh" || block.fails }, block, path);
}

/** Ends programs with everything that they started. Without a list, all that is left. */
export function stop(pids: Iterable<number> = [...running]): void {
	for (const pid of pids) {
		if (running.delete(pid)) {
			signal(pid, "SIGKILL");
		}
	}
}

/** Whether a program that ended left others running. */
const isLeft = (pid: number) => HAS_GROUPS && signal(pid, 0);

function signal(pid: number, kind: "SIGKILL" | 0): boolean {
	try {
		return process.kill(HAS_GROUPS ? -pid : pid, kind);
	} catch {
		return false;
	}
}

const failed = (failure: string): Result => ({ failure, printed: [], details: [] });

function sourceOf({ code }: RunBlock, name: string): string {
	return name === "php" && !code.some((line) => line.includes("<?php")) ? `<?php ${code.join("\n")}` : code.join("\n");
}

/** The file behind `file=`. One that a block shows a part of runs as a whole. */
export function writtenFile(written: string, { page, content }: Pick<Runner, "page" | "content">): string {
	const path = written.replace(/#.*$/, "");
	return path.startsWith("/") ? join(content, path) : resolve(dirname(page), path);
}

/** Undefined when the name leads out of the folder. */
function save(name: string, text: string, { folder }: Runner): string | undefined {
	const path = resolve(folder, name);
	if (!path.startsWith(folder + sep)) {
		return undefined;
	}
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${text}\n`);
	return path;
}

async function start(command: string[], runner: Runner & { isMerged: boolean }, block: RunBlock, script?: string): Promise<Result> {
	const { root, folder, timeout, isMerged, started } = runner;
	// In one file, what a program prints and its mistakes stay in the order in which they came.
	const logs = [".stdout", isMerged ? ".stdout" : ".stderr"].map((name) => join(folder, name)) as [string, string];
	const out = openSync(logs[0], "w");
	const err = isMerged ? out : openSync(logs[1], "w");
	const hasColors = block.output?.lang === "ansi";
	const env: Record<string, string | undefined> = {
		...process.env,
		PATH: [join(root, "node_modules/.bin"), process.env.PATH].join(delimiter),
		PYTHONPATH: [root, join(root, "src"), process.env.PYTHONPATH].filter(Boolean).join(delimiter),
		PYTHONDONTWRITEBYTECODE: "1",
		PROJECT: root,
		TZ: "UTC",
		COLUMNS: "80",
		NO_COLOR: hasColors ? undefined : "1",
		FORCE_COLOR: hasColors ? "1" : undefined,
	};
	let isLate = false;
	const child = Bun.spawn(command, { cwd: folder, env, stdin: "ignore", stdout: out, stderr: err, detached: HAS_GROUPS });
	running.add(child.pid);
	started.push(child.pid);
	const timer = setTimeout(() => {
		isLate = true;
		stop([child.pid]);
	}, timeout);
	const code = await child.exited;
	clearTimeout(timer);
	isLeft(child.pid) || running.delete(child.pid);
	closeSync(out);
	isMerged || closeSync(err);
	const read = (path: string) => plainPaths(readFileSync(path, "utf8"), runner, block, script).split(/\r?\n/);
	const printed = read(logs[0]).map((line) => (hasColors ? line : Bun.stripANSI(line)));
	const details = trimmed(read(logs[1]).filter((line) => line !== MARK).map((line) => Bun.stripANSI(line)));
	if (isLate) {
		return { failure: `still running after ${timeout / 1000} s`, printed, details };
	}
	if (block.fails) {
		return { failure: code === 0 ? "the page says that this fails, but it works" : undefined, printed, details };
	}
	return { failure: code === 0 ? undefined : `stopped with code ${code}`, printed, details };
}

/** Names the line on the page instead of the one in our file, and no folder that differs each time. */
function plainPaths(text: string, { folder, page }: Runner, block: RunBlock, script: string | undefined): string {
	const isOurs = script?.startsWith(folder + sep) === true;
	const named = isOurs ? text.replaceAll(new RegExp(`(?:file://)?${RegExp.escape(script)}:(\\d+)`, "g"), (_, line) => `${relative(process.cwd(), page)}:${block.line + Number(line)}`) : text;
	return named.replaceAll(folder + sep, "").replaceAll(folder, ".");
}

/** What was printed before each mark. The last part is that of a command that did not get to its mark. */
function splitAt(lines: string[], mark: string): string[][] {
	const parts: string[][] = [[]];
	for (const line of lines) {
		if (line === mark) {
			parts.push([]);
		} else {
			parts.at(-1)?.push(line);
		}
	}
	return parts;
}
