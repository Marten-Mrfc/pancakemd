import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { CODE } from "./package-dir";

/**
 * Whether this is the program that `scripts/compile.ts --machine-code` makes. It starts at once, but has no compiler
 * for the code of a site, which then runs slower.
 */
export const isMachineCode: boolean = globalThis.pancakemdWorker !== undefined;

/**
 * Whether Bun is in the program too. It then lacks the command that runs JavaScript, and that needs another Bun.
 * `Bun.isStandaloneExecutable` is also true for machine code that Bun itself started.
 */
export const isWholeProgram: boolean = isMachineCode && basename(process.execPath).startsWith("pancakemd");

/** From here on, a package that a component uses on every page costs more time than starting again. */
const MANY_PAGES = 200;
/** What Bun says about code that only works in JavaScript, such as a package that replaces `Array.prototype.push`. */
const REFUSED = /bun compile differs from bun run/;
/** As in bin/pancakemd.cjs. */
const SHORT_RUN = {
	BUN_JSC_useFTLJIT: "false",
	BUN_JSC_thresholdForJITAfterWarmUp: "2000",
	BUN_JSC_thresholdForOptimizeAfterWarmUp: "5000",
};

class NeedsJavaScript extends Error {}

/** Call it before anything is written. */
export function checkPackages(usesPackages: boolean, pages: number): void {
	if (isMachineCode && usesPackages && pages >= MANY_PAGES && findBun()) {
		throw new NeedsJavaScript();
	}
}

function isRefused(error: unknown): boolean {
	return error instanceof Error && REFUSED.test(error.message);
}

function findBun(): string | undefined {
	const file = isWholeProgram ? Bun.which("bun") : process.execPath;
	return file && existsSync(join(CODE, "cli.js")) ? file : undefined;
}

/** What to do about code that only works in JavaScript, when there is no Bun to run it. */
export function needsBun(error: unknown): string | undefined {
	return isWholeProgram && isRefused(error)
		? "A package of this site changes how JavaScript itself works, which the compiled PancakeMD does not allow. Install Bun from https://bun.sh, and PancakeMD uses it for this site"
		: undefined;
}

/** Runs the same command as JavaScript when that can do what failed here, and gives its exit code. */
export async function startAgain(error: unknown, args: string[]): Promise<number | undefined> {
	const canDo = error instanceof NeedsJavaScript || isRefused(error);
	const bun = isMachineCode && canDo ? findBun() : undefined;
	if (!bun) {
		return undefined;
	}
	const child = Bun.spawn([bun, join(CODE, "cli.js"), ...args], {
		stdio: ["inherit", "inherit", "inherit"],
		env: { ...(args[0] === "build" ? SHORT_RUN : {}), ...process.env, PANCAKEMD_AGAIN: "1" },
	});
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
		process.on(signal, () => child.kill(signal));
	}
	return child.exited;
}
