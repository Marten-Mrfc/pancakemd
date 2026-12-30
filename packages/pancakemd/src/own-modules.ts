import { type BunPlugin, plugin } from "bun";
import { createRequire } from "node:module";
import { join } from "node:path";
import { CODE, PACKAGE } from "./package-dir";
import { inPackage } from "./ready-made";

type Modules = Record<string, () => unknown>;

const OWN = /^pancakemd(?:\/|$)/;
const require = createRequire(join(CODE, "index.ts"));

let compiled: Modules = {};

/** The published package has its modules in one file, by path in the package. In the repository there is none. */
export function useCompiled(modules: Modules): void {
	compiled = modules;
	shareCompiled();
}

/** A module of the package by its file. */
export function ownImport(file: string): unknown {
	const load = compiled[inPackage(file)];
	return load ? load() : require(file);
}

/** A linked package finds another copy of pancakemd, or none. There has to be one, because components share what is rendering. */
export function ownModule(path: string): string | undefined {
	return OWN.test(path) ? Bun.resolveSync(path, PACKAGE) : undefined;
}

/** For bundles, which are made from the source files. */
export const ownModules: BunPlugin = {
	name: "pancakemd-own-modules",
	setup(build) {
		build.onResolve({ filter: OWN }, ({ path }) => ({ path: ownModule(path) ?? path }));
	},
};

/**
 * Gives the components and the configuration of a user the modules that are already in use, by the names they import.
 * They would load the source files next to them otherwise, and components have to share what is rendering.
 */
function shareCompiled(): void {
	plugin({
		name: "pancakemd-compiled",
		setup(build) {
			for (const [file, load] of Object.entries(compiled)) {
				for (const name of importNames(file)) {
					build.module(name, () => ({ exports: load() as Record<string, unknown>, loader: "object" }));
				}
			}
		},
	});
}

/** As in the "exports" of package.json. */
function importNames(file: string): string[] {
	const [, folder, name = "", extension] = /^(src|theme)\/(.+)\.(tsx?)$/.exec(file) ?? [];
	if (folder === "theme") {
		return [`pancakemd/theme/${extension === "ts" ? "lib/" : ""}${name}`];
	}
	const names: Record<string, string[]> = { index: ["pancakemd"], "jsx-runtime": ["pancakemd/jsx-runtime", "pancakemd/jsx-dev-runtime"] };
	return names[name] ?? [`pancakemd/${name}`];
}
