import { readFileSync, readdirSync } from "node:fs";

const KEPT = ["PATH", "HOME", "LANG", "TMPDIR", "HTTPS_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE"];

/** Only what a plain shell has: some tools behave differently with other variables, such as those of an AI agent. */
export function environment(more: Record<string, string> = {}): Record<string, string> {
	const own = Object.fromEntries(KEPT.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
	return { ...own, CI: "1", NO_UPDATE_NOTIFIER: "1", ASTRO_TELEMETRY_DISABLED: "1", ...more };
}

export interface Taken {
	/** Milliseconds. */
	time: number;
	/** Milliseconds of processor time of all processes together. */
	cpu: number;
}

export class TooSlow extends Error {}

/** Runs a command until it ends. */
export async function run(command: string[], cwd: string, env: Record<string, string>, limit: number, seen?: (pid: number) => void): Promise<Taken> {
	const started = performance.now();
	const proc = Bun.spawn(command, { cwd, env, stdout: "pipe", stderr: "pipe", detached: true });
	seen?.(proc.pid);
	let late = false;
	const timer = setTimeout(() => {
		late = true;
		end(proc.pid);
	}, limit);
	const [output, errors, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
	const time = performance.now() - started;
	clearTimeout(timer);
	if (late) {
		throw new TooSlow(`not done after ${Math.round(limit / 60_000)} minutes`);
	}
	if (code !== 0) {
		throw new Error(`${command.join(" ")} failed\n${(output + errors).slice(-1500)}`);
	}
	return { time, cpu: Number(proc.resourceUsage()?.cpuTime.total ?? 0) / 1000 };
}

/** Stops a process that was started detached, and everything that it started. */
export function end(pid: number): void {
	try {
		process.kill(-pid, "SIGKILL");
	} catch {
		// It has ended by itself.
	}
}

const read = (path: string) => {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return "";
	}
};

/** Bytes in memory of a process and all that it started. What they share counts once. Linux only. */
export function memoryOf(pid: number): number {
	const children = new Map<number, number[]>();
	for (const name of readdirSync("/proc").filter((entry) => /^\d+$/.test(entry))) {
		const parent = Number(read(`/proc/${name}/stat`).replace(/^.*\) /s, "").split(" ")[1]);
		children.set(parent, [...(children.get(parent) ?? []), Number(name)]);
	}
	const all = [pid];
	for (const one of all) {
		all.push(...(children.get(one) ?? []));
	}
	return all.reduce((sum, one) => sum + Number(/^Pss:\s+(\d+)/m.exec(read(`/proc/${one}/smaps_rollup`))?.[1] ?? 0) * 1024, 0);
}

/**
 * How often something else emptied the file cache of the system, since it started. Some cloud computers do that to save
 * memory, and whatever runs at that moment has to read its files from the disk again. 0 where the log is not readable.
 */
export function emptied(): number {
	return Bun.spawnSync(["dmesg"], { stderr: "ignore" }).stdout.toString().split("drop_caches").length - 1;
}

/** Waits until the disk has everything of the build before, and reads the files of a tool, so that all begin alike. */
export async function settle(folders: string[]): Promise<void> {
	await Bun.spawn(["sync"]).exited;
	await Bun.spawn(["sh", "-c", 'find "$@" -type f -print0 | xargs -0 cat > /dev/null', "sh", ...folders], { stdout: "ignore", stderr: "ignore" }).exited;
}
