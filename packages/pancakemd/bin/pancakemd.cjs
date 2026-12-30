#!/usr/bin/env node
// PancakeMD is a program for each system, with the parts of Bun that it needs in it. This starts it, so that projects only
// need Node. Without that program it runs on Bun itself.
// Node reads a CommonJS file sooner than a module, and every command waits for this one.
const { existsSync, readdirSync } = require("node:fs");
const { dirname, join } = require("node:path");

const compiled = join(__dirname, "../compiled/cli.js");
/** In the repository of PancakeMD the compiled code can be older than the source. */
const isPackage = existsSync(compiled) && !existsSync(join(__dirname, "../../../crates/core"));
const cli = isPackage ? compiled : join(__dirname, "../src/cli.ts");
const SCOPE = "@pancakemd";
const musl = process.platform === "linux" && isMusl();

/** A build is over before the slower and better steps of the JavaScript engine pay back. The same is in src/machine-code.ts. */
const SHORT_RUN = {
	BUN_JSC_useFTLJIT: "false",
	BUN_JSC_thresholdForJITAfterWarmUp: "2000",
	BUN_JSC_thresholdForOptimizeAfterWarmUp: "5000",
};

if (process.versions.bun) {
	import(cli);
} else {
	start();
}

function start() {
	const own = ownProgram();
	if (own) {
		run(own, [], { PANCAKEMD_CODE: dirname(compiled) });
		return;
	}
	const bun = bundledBun();
	const program = bun && machineCode(bun.version);
	if (program) {
		run(bun.file, ["--aot-program-file", program], { PANCAKEMD_CODE: dirname(compiled) });
		return;
	}
	const file = bun?.file ?? installedBun();
	if (!file) {
		const isOff = process.env.PANCAKEMD_MACHINE_CODE === "0" && isPackage;
		console.error(`\n  ✗ ${isOff ? "PANCAKEMD_MACHINE_CODE=0 needs Bun, which is not installed here." : `The program for this system, ${SCOPE}/${system()}, is not installed. Install dependencies again without --omit=optional,`}`);
		console.error(`    ${isOff ? "Install it" : "or install Bun yourself"}: https://bun.sh\n`);
		process.exit(1);
	}
	run(file, [cli], process.argv[2] === "build" ? SHORT_RUN : {});
}

function run(bun, first, settings) {
	const args = [...first, ...process.argv.slice(2)];
	const env = { ...settings, ...process.env, PANCAKEMD_STARTED_BY: "node" };
	// Bun takes the place of Node, which has nothing left to do. Windows cannot do that, and has the function all the same.
	if (process.execve && process.platform !== "win32" && bun !== "bun") {
		try {
			process.execve(bun, [bun, ...args], env);
		} catch {
			// Then it starts beside Node.
		}
	}
	const child = require("node:child_process").spawn(bun, args, { stdio: "inherit", windowsHide: true, env });
	for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
		process.on(signal, () => child.kill(signal));
	}
	child.on("error", (error) => {
		console.error(`\n  ✗ Could not start Bun at ${bun}: ${error.message}\n`);
		process.exit(1);
	});
	child.on("exit", (code, signal) => process.exit(code ?? (signal === "SIGINT" ? 130 : 1)));
}

/** As in scripts/targets.ts. */
function system() {
	const libc = { linux: musl ? "-musl" : "-gnu", win32: "-msvc" }[process.platform] ?? "";
	return `${process.platform}-${process.arch}${libc}`;
}

function usesMachineCode() {
	return isPackage && process.env.PANCAKEMD_MACHINE_CODE !== "0";
}

/** PancakeMD and Bun in one file, from `scripts/compile.ts --program`. */
function ownProgram() {
	const folder = usesMachineCode() && folderOf(`${SCOPE}/${system()}`);
	const file = folder && join(folder, process.platform === "win32" ? "pancakemd.exe" : "pancakemd");
	return file && existsSync(file) ? file : undefined;
}

/** For the file of a release on GitHub, from `scripts/compile.ts --machine-code`. It only works with the version of Bun in its name. */
function machineCode(version) {
	const name = `bun-${version}.aot`;
	return usesMachineCode() ? [join(dirname(compiled), name), join(__dirname, `../native/${system()}-${name}`)].find(existsSync) : undefined;
}

/** The package with only the program of Bun. The "bun" package needs an install script, which many projects block. */
function bundledBun() {
	const arch = process.arch === "arm64" ? "aarch64" : process.arch;
	const platform = process.platform === "win32" ? "windows" : process.platform;
	const folder = folderOf(`@oven/bun-${platform}-${arch}${musl ? "-musl" : ""}`);
	const file = folder && join(folder, "bin", process.platform === "win32" ? "bun.exe" : "bun");
	return file && existsSync(file) ? { file, version: require(join(folder, "package.json")).version } : undefined;
}

function folderOf(name) {
	try {
		return dirname(require.resolve(`${name}/package.json`));
	} catch {
		return undefined;
	}
}

/** Alpine and other systems without glibc. */
function isMusl() {
	try {
		return readdirSync("/lib").some((file) => file.startsWith("ld-musl-"));
	} catch {
		return false;
	}
}

function installedBun() {
	return require("node:child_process").spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0 ? "bun" : undefined;
}
