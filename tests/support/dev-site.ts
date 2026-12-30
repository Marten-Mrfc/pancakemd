import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { ARGS, BUN } from "./cli";
import { ROOT } from "./kitchen-sink";
import { test as base } from "./test";

export { expect } from "./test";

export interface DevSite {
	url: string;
	write(file: string, text: string): void;
	remove(file: string): void;
}

const PACKAGE = join(ROOT, "packages/pancakemd");
const TMP = join(ROOT, "tests/.tmp");
const START_TIMEOUT = 10_000;

function freePort(): Promise<number> {
	return new Promise((resolve) => {
		const probe = createServer().listen(0, () => {
			const { port } = probe.address() as { port: number };
			probe.close(() => resolve(port));
		});
	});
}

function ready(server: ChildProcess): Promise<void> {
	return new Promise((resolve, reject) => {
		let output = "";
		const timer = setTimeout(() => reject(new Error(`pancakemd did not start:\n${output}`)), START_TIMEOUT);
		const read = (chunk: Buffer) => {
			output += chunk.toString();
			if (output.includes("http://")) {
				clearTimeout(timer);
				resolve();
			}
		};
		server.stdout?.on("data", read);
		server.stderr?.on("data", read);
		server.on("exit", (code) => reject(new Error(`pancakemd stopped with ${code}:\n${output}`)));
	});
}

type Start = (files: Record<string, string>) => Promise<DevSite>;

/**
 * `startDev(files)` serves a small site with `pancakemd dev`, for tests that edit files while the browser looks.
 * `startBuilt(files)` serves the built site, for what only a build does.
 */
export const test = base.extend<{ startDev: Start; startBuilt: Start }>({
	startDev: serve("dev"),
	startBuilt: serve("preview"),
});

function serve(command: "dev" | "preview") {
	return async ({}, use: (start: Start) => Promise<void>) => {
		const cleanups: (() => void)[] = [];
		await use(async (files) => {
			mkdirSync(TMP, { recursive: true });
			const root = mkdtempSync(join(TMP, "dev-"));
			cleanups.push(() => rmSync(root, { recursive: true, force: true }));
			mkdirSync(join(root, "node_modules"));
			symlinkSync(PACKAGE, join(root, "node_modules/pancakemd"), "junction");
			const write = (file: string, text: string) => {
				mkdirSync(dirname(join(root, file)), { recursive: true });
				writeFileSync(join(root, file), text);
			};
			for (const [file, text] of Object.entries(files)) {
				write(file, text);
			}
			const port = await freePort();
			if (command === "preview") {
				execFileSync(BUN, [...ARGS, "build", root], { stdio: "pipe" });
			}
			const args = [...ARGS, command, root, "--port", String(port)];
			const server = spawn(BUN, args, { stdio: "pipe", env: { ...process.env, NO_COLOR: "1" } });
			cleanups.unshift(() => {
				server.removeAllListeners("exit");
				server.kill();
			});
			await ready(server);
			return { url: `http://localhost:${port}/`, write, remove: (file) => rmSync(join(root, file)) };
		});
		for (const cleanup of cleanups) {
			cleanup();
		}
	};
}
