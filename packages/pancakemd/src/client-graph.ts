import { ownModule } from "./own-modules";
import { readFileSync } from "node:fs";
import { basename, dirname, extname } from "node:path";

const CODE = /\.[cm]?[jt]sx?$/;
/** Not a drive of Windows, which is one letter. */
const REMOTE = /^[a-z][a-z\d+.-]+:/i;

const transpilers = { ts: new Bun.Transpiler({ loader: "ts" }), tsx: new Bun.Transpiler({ loader: "tsx" }) };

/** What scripts import, found without bundling them. */
export interface Graph {
	/** The files that run at once, by path. */
	files: Set<string>;
	/** The files that `import()` gets when they are needed. */
	later: Set<string>;
}

/** `scan` can be from `scanner`, for a caller that asks about the same files more than once. */
export function graphOf(entries: Iterable<string>, scan: Scan = scanFile): Graph {
	const files = new Set(entries);
	const later = new Set<string>();
	for (const file of files) {
		if (!CODE.test(file)) {
			continue;
		}
		for (const { path, kind } of scan(file).imports) {
			const target = locate(path, file);
			if (target) {
				(kind === "dynamic-import" ? later : files).add(target);
			}
		}
	}
	return { files, later };
}

/** The names a module exports, or undefined when it passes on those of another module. */
export function exportsOf(file: string, scan: Scan = scanFile): string[] | undefined {
	const { exports, passesOn } = scan(file);
	return passesOn ? undefined : exports;
}

/** The file an import stands for. Undefined for an address on the web and for what the bundler has to report as missing. */
export function locate(path: string, importer: string): string | undefined {
	if (REMOTE.test(path)) {
		return undefined;
	}
	try {
		return ownModule(path) ?? Bun.resolveSync(path, dirname(importer));
	} catch {
		return undefined;
	}
}

export function moduleName(file: string): string {
	return basename(file, extname(file));
}

interface Scanned {
	imports: Bun.Import[];
	exports: string[];
	/** Has an `export *`. */
	passesOn: boolean;
}

type Scan = (file: string) => Scanned;

/** Reads each file once. Files that change later are not noticed. */
export function scanner(): Scan {
	const known = new Map<string, Scanned>();
	return (file) => known.get(file) ?? known.set(file, scanFile(file)).get(file)!;
}

function scanFile(file: string): Scanned {
	const code = readFileSync(file, "utf8");
	return { ...transpilers[/x$/.test(file) ? "tsx" : "ts"].scan(code), passesOn: /^export\s*\*/m.test(code) };
}
