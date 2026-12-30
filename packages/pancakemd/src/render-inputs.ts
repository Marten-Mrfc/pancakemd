import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { type ResolvedConfig, workerConfig } from "./config";
import { VERSION } from "./log";
import { localEngine } from "./native";
import { cacheFolder } from "./cache-folder";
import { CODE, PACKAGE, isCompiled } from "./package-dir";

const SCRIPT = /\.[jt]sx?$/;
const CLIENT = /\.client\.[jt]s$/;
const IMPORT = /\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g;
const TYPE_IMPORT = /\bimport\s+type\b[^;'"]*from\s*["'][^"']+["']/g;
const PACKAGE_NAME = /^(?!node:|bun:|bun$|[.#/])/;
const OWN = /^pancakemd(?:\/|$)/;

/** The year in a footer is the one thing about the present that many sites show. */
const YEAR = /new Date\(\)\.get(?:UTC)?FullYear\(\)/g;

/** What a component can get from outside the site, or keep from one page to the next. */
const OUTSIDE = [
	/\b(?:process|Bun|fetch|globalThis|global|self|require|crypto|performance|navigator|WebSocket|XMLHttpRequest|eval|Function|Atomics|SharedArrayBuffer)\b/,
	/\bimport\s*\(|\bimport\.meta\b|\bMath\.random\b|\bawait\b/,
	/\bDate\b(?!\s*\(\s*[^)\s])/,
	/\.format(?:ToParts)?\(\s*\)/,
	/^(?:export\s+)?(?:let|var)\b/m,
	/^(?:export\s+)?const\s[^=\n]*=\s*(?:new\s+(?:Map|Set|WeakMap|WeakSet|Array)\b|\[\s*\]|\{\s*\})/m,
];

export interface RenderInputs {
	/** Where the list of pages stays between builds. Not there when pages can depend on something that is not in the site. */
	file?: string;
	/** Changes with everything that pages depend on, besides their content and what the engine knows about the site. */
	text: string;
	/** Whether a component imports something from npm. */
	usesPackages: boolean;
}

/** Looks at everything of the site that runs or is read while pages render. */
export function renderInputs(config: ResolvedConfig): RenderInputs {
	const files = new Map<string, string>();
	const read = (file: string): Buffer => {
		const bytes = readFileSync(file);
		files.set(file, Bun.hash(bytes).toString(36));
		return bytes;
	};
	const scripts = new Set<string>();
	const folders = [config.components, ...config.packages.map(({ components }) => components)];
	for (const file of [...folders, join(config.content, "data")].flatMap(filesIn)) {
		if (SCRIPT.test(file) && !CLIENT.test(file)) {
			scripts.add(file);
			continue;
		}
		read(file);
	}
	let isKnown = true;
	let usesPackages = false;
	for (const file of scripts) {
		const code = read(file).toString();
		if (!SCRIPT.test(file)) {
			continue;
		}
		const plain = code.replace(YEAR, "0").replace(TYPE_IMPORT, "");
		const imports = Array.from(plain.matchAll(IMPORT), ([, from, only]) => from ?? only ?? "");
		const next = imports.map((path) => (path.startsWith(".") ? found(path, file) : OWN.test(path) ? "" : undefined));
		usesPackages ||= imports.some((path, i) => next[i] === undefined && PACKAGE_NAME.test(path));
		isKnown &&= !next.includes(undefined) && !OUTSIDE.some((pattern) => pattern.test(plain));
		next.forEach((path) => path && scripts.add(path));
	}
	const { TZ, LANG, LC_ALL } = process.env;
	const own = [VERSION, Bun.version, ownCode(), diagrams(config.root), new Date().getFullYear(), TZ, LANG, LC_ALL, workerConfig(config)];
	const name = `pages-${Bun.hash(config.out).toString(36)}.txt`;
	return {
		file: isKnown ? join(cacheFolder(config.root), name) : undefined,
		text: JSON.stringify([...own, ...[...files].sort(([a], [b]) => (a < b ? -1 : 1))]),
		usesPackages,
	};
}

function found(path: string, from: string): string | undefined {
	try {
		return Bun.resolveSync(path, dirname(from));
	} catch {
		return undefined;
	}
}

function filesIn(folder: string): string[] {
	if (!existsSync(folder)) {
		return [];
	}
	return readdirSync(folder, { withFileTypes: true, recursive: true })
		.map((entry) => join(entry.parentPath, entry.name))
		.filter((file) => statSync(file).isFile());
}

/** An installed package only changes with its version, and the sources here at any time. */
function ownCode(): string {
	const folders = isCompiled ? [CODE] : [CODE, join(PACKAGE, "theme")];
	const engine = localEngine();
	return [...folders.flatMap(filesIn), ...(engine ? [engine] : [])]
		.map((file) => {
			const { size, mtimeMs } = statSync(file);
			return `${file} ${size} ${mtimeMs}`;
		})
		.sort()
		.join("\n");
}

/** What the package that draws diagrams says about itself. A site installs it for its own use. */
function diagrams(root: string): string | undefined {
	const entry = found("@mermanjs/node", join(root, "index.ts"));
	let folder = entry && dirname(entry);
	while (folder && folder !== dirname(folder)) {
		const manifest = join(folder, "package.json");
		if (existsSync(manifest)) {
			return readFileSync(manifest, "utf8");
		}
		folder = dirname(folder);
	}
	return undefined;
}
