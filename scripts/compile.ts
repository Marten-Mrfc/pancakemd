import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { BunPlugin } from "bun";
import { defaultDevScript, defaultScripts } from "../packages/pancakemd/src/client-bundle";
import { loadConfig } from "../packages/pancakemd/src/config";
import { sourceFiles } from "../packages/pancakemd/src/files";
import { ownModules } from "../packages/pancakemd/src/own-modules";
import { pageFiles, scriptSelector, styleSelector } from "../packages/pancakemd/src/page-files";
import { type ReadyMade, inPackage } from "../packages/pancakemd/src/ready-made";
import { small } from "../packages/pancakemd/src/styles";
import { programName } from "./targets";
import { packageManager } from "../package.json";
import { jsxToStrings } from "./jsx-strings";

/**
 * Puts the modules of the package in one file with bytecode, which starts several times faster than the sources:
 * bun scripts/compile.ts [package folder]. Packing the package does it, and removes it afterwards with --remove. The sources stay in the package, for the types and to copy components from.
 *
 * With --machine-code <folder> it makes machine code of the same modules instead, for this system. That needs Bun to run.
 * With --program <folder> it makes one program of the machine code and the parts of Bun that it needs, for this system.
 */
const SOURCE = join(import.meta.dir, "../packages/pancakemd");
const { values, positionals } = parseArgs({ options: { remove: { type: "boolean" }, "machine-code": { type: "string" }, program: { type: "string" } }, allowPositionals: true });
const target = join(positionals[0] ?? SOURCE, "compiled");
const machineCode = values["machine-code"];

/** Bytecode and machine code only work with the version of Bun that made them, and the package installs this one. */
const wanted = packageManager.replace("bun@", "");
if (Bun.version !== wanted) {
	console.error(`This is Bun ${Bun.version}, and the package comes with ${wanted}, which cannot use what this makes.`);
	if (process.env.CI) {
		process.exit(1);
	}
}

/** Loaded only when a site uses them, and not part of the package. */
const EXTERNAL = ["sharp", "typescript", "@mermanjs/node"];

/**
 * What a site can use in its own config and components, which nothing here can see. The JIT is for those too. The numbers
 * are in https://bun.com/docs/compiler/size. Without a name in one of these lists, Bun leaves out what we do not use.
 */
const KEPT =
	"jit interpreter bundler macros spawn execve process-kill process-report dialogs ipc native-code native-addons ffi source-maps image archive sqlite sql redis s3 html-rewriter webassembly shell fetch serve sockets dns http2 http3 bundled-root-certs websocket udp worker node-vm node-crypto web-crypto password brotli intl intl-segmenter temporal bun-jsc serialize shadow-realm module-graph mmap alloc-unsafe plugin fs-router terminal cron secrets markdown yaml toml json5 jsonc jsonl xml glob semver diff color cookie csrf hash crypto-hasher url-pattern inspector profiler";
/** The commands of Bun itself: installing, testing, checking and compiling. They are half of it. */
const LEFT_OUT = ["cli", "aot", "check", "create", "fmt", "install", "lint", "repl", "run", "test", "upgrade"];

/** What the name of an interface text can look like. Between two quotes in a script there also is a lot of code. */
const TEXT_NAME = /^[\w.-]{2,60}$/;

/** Everything that a command, a worker or a component of a user can ask for by name. */
const modules = [
	...["cli", "worker", "index", "components", "jsx-runtime", "diagram"].map((name) => join(SOURCE, `src/${name}.ts`)),
	...readdirSync(join(SOURCE, "theme"))
		.filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".client.ts"))
		.map((name) => join(SOURCE, "theme", name)),
];
const entry = "pancakemd-modules";
const list = modules.map((file) => `${JSON.stringify(inPackage(file))}: () => require(${JSON.stringify(file)})`);

const ENTRY = `const { useCompiled } = require(${JSON.stringify(join(SOURCE, "src/own-modules.ts"))});
const { useReadyMade } = require(${JSON.stringify(join(SOURCE, "src/ready-made.ts"))});
export const modules = {\n${list.join(",\n")}\n};
useCompiled(modules);
`;
/** Machine code has the same in the program, where nothing has to read it. */
const READ_THEME = `useReadyMade(() => JSON.parse(require("node:fs").readFileSync(globalThis.pancakemdCode + "/theme.json", "utf8")));\n`;

const source: BunPlugin = {
	name: "pancakemd-compile",
	setup(build) {
		build.onResolve({ filter: /^pancakemd-modules$/ }, () => ({ path: entry, namespace: "entry" }));
		build.onLoad({ filter: /.*/, namespace: "entry" }, () => ({
			contents: ENTRY + READ_THEME,
			loader: "ts",
			resolveDir: SOURCE,
		}));
		build.onLoad({ filter: /\.tsx$/ }, async ({ path }) => ({ contents: jsxToStrings(await Bun.file(path).text()), loader: "js" }));
	},
};

if (machineCode) {
	await compileToMachineCode(join(machineCode, `bun-${Bun.version}.aot`), { runtime: false });
	process.exit();
}
if (values.program) {
	const file = join(values.program, programName(process.platform));
	await compileToMachineCode(file, { trim: { allow: KEPT.split(" "), remove: LEFT_OUT } });
	process.exit();
}
rmSync(target, { recursive: true, force: true });
if (values.remove) {
	process.exit();
}
const result = await Bun.build({
	entrypoints: [entry],
	outdir: target,
	naming: "modules.js",
	target: "bun",
	format: "cjs",
	bytecode: true,
	external: EXTERNAL,
	define: { "import.meta.dir": "undefined" },
	jsx: { development: false },
	plugins: [source, ownModules],
	throw: false,
});
if (!result.success) {
	console.error(result.logs.map(String).join("\n"));
	process.exit(1);
}
mkdirSync(target, { recursive: true });
for (const name of ["cli", "worker"]) {
	writeFileSync(join(target, `${name}.js`), `globalThis.pancakemdCode = __dirname;\nrequire("./modules.js").modules["src/${name}.ts"]();\n`);
}
writeFileSync(join(target, "theme.json"), JSON.stringify(await readyMade()));
writeFileSync(join(target, "package.json"), '{ "type": "commonjs" }\n');
copyFileSync(join(SOURCE, "../../CHANGELOG.md"), join(target, "CHANGELOG.md"));
console.log(`compiled ${modules.length} modules to ${target}`);

/**
 * One file for this system, which does not have to read or warm up the code. Without a runtime it is for one version of
 * Bun, and `bun --aot-program-file` starts it. The files in `compiled` stay beside it, as the way back.
 */
async function compileToMachineCode(file: string, runtime: { runtime: false } | { trim: { allow: string[]; remove: string[] } }): Promise<void> {
	// Workers start the same file, and only find it when it is a real one.
	const start = join(SOURCE, "machine-code-entry.ts");
	const theme = join(SOURCE, "machine-code-theme.js");
	writeFileSync(theme, `module.exports = ${JSON.stringify(await readyMade())};\n`);
	const globals = "globalThis.pancakemdCode = process.env.PANCAKEMD_CODE;\nglobalThis.pancakemdWorker = Bun.main;\n";
	writeFileSync(start, `${globals}${ENTRY}useReadyMade(() => require(${JSON.stringify(theme)}));\nmodules[Bun.isMainThread ? "src/cli.ts" : "src/worker.ts"]();\n`);
	try {
		const result = await Bun.build({
			entrypoints: [start],
			compile: {
				aot: true,
				...runtime,
				outfile: file,
				// The config, components and data of a site, and what they import.
				aotAllowCodeFromDisk: true,
				autoloadDotenv: true,
				autoloadBunfig: true,
				autoloadTsconfig: true,
				autoloadPackageJson: true,
			},
			target: "bun",
			external: EXTERNAL,
			define: { "import.meta.dir": "undefined" },
			jsx: { development: false },
			plugins: [source, ownModules],
			throw: false,
		});
		if (!result.success) {
			console.error(result.logs.map(String).join("\n"));
			process.exit(1);
		}
		copyFileSync(join(SOURCE, "../../CHANGELOG.md"), join(target, "CHANGELOG.md"));
console.log(`compiled ${modules.length} modules to machine code in ${file}`);
	} finally {
		rmSync(start);
		rmSync(theme);
	}
}

/** The styles and scripts of the default theme, as a build makes them. */
async function readyMade(): Promise<ReadyMade> {
	const root = mkdtempSync(join(tmpdir(), "pancakemd-compile-"));
	mkdirSync(join(root, "content"));
	writeFileSync(join(root, "content/index.md"), "# Home\n");
	const config = await loadConfig(root);
	const looks = readdirSync(join(config.theme, "styles/looks")).map((file) => file.replace(/\.css$/, "") as NonNullable<typeof config.look>);
	const all = [undefined, ...looks].flatMap((look) => sourceFiles({ ...config, look }).themeStyles);
	const styles = await Promise.all(all.map(async (style): Promise<[string, string]> => [inPackage(style.file), await small(style)]));
	const { clients } = sourceFiles(config);
	const selectors = [
		...all.map(({ file }) => [inPackage(file), styleSelector(file) ?? ""]),
		...[...clients.values()].map((file) => [inPackage(file), scriptSelector(file) ?? ""]),
	];
	const { files, ...parts } = await defaultScripts(config, pageFiles(config).filter(({ kind }) => kind === "js"));
	const scripts = { ...parts, files: files.map((file) => ({ ...file, quoted: file.quoted.filter((text) => TEXT_NAME.test(text)) })) };
	const devScript = await defaultDevScript(config);
	rmSync(root, { recursive: true });
	return { styles: Object.fromEntries(styles), selectors: Object.fromEntries(selectors), scripts, devScript };
}
