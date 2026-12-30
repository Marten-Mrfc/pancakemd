import { existsSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { PACKAGE_CONFIG } from "./package-config";
import { slashes } from "./paths";

const FOLDER = "components";

/** A folder with components, styles, scripts and options that a site builds on, between the theme and its own. */
export interface ExtendedPackage {
	/** As written in `extends`: the name of a package, or a path. */
	name: string;
	folder: string;
	/** Its components folder, which a package with only options does not have. */
	components: string;
	/** Part of the project or linked to it, so dev watches it. */
	isLocal: boolean;
}

/** Throws with an explanation when a package cannot be used. */
export function findPackages(root: string, names: string | string[] | undefined): ExtendedPackage[] {
	return [names ?? []].flat().map((name) => findPackage(root, name));
}

function findPackage(root: string, name: string): ExtendedPackage {
	const isPath = /^\.{1,2}(?:[\\/]|$)/.test(name) || isAbsolute(name);
	const found = isPath ? resolve(root, name) : installed(root, name);
	if (!found || !existsSync(found)) {
		throw new Error(isPath ? `the folder ${name} does not exist` : `the package ${name} is not installed. Run: npm install ${name}`);
	}
	const folder = realpathSync(found);
	const components = join(folder, FOLDER);
	if (!existsSync(components) && !existsSync(join(folder, PACKAGE_CONFIG))) {
		throw new Error(`${name} has no ${FOLDER} folder and no ${PACKAGE_CONFIG}, so there is nothing to take from it`);
	}
	return { name, folder, components, isLocal: !components.split(sep).includes("node_modules") };
}

function installed(root: string, name: string): string | undefined {
	for (let dir = root; ; dir = dirname(dir)) {
		const folder = join(dir, "node_modules", name);
		if (existsSync(folder)) {
			return folder;
		}
		if (dir === dirname(dir)) {
			return undefined;
		}
	}
}

/** How a file in `from` imports something from the components of a package. */
export function importPath({ name, components }: ExtendedPackage, from: string): string {
	const isPath = /^[./\\]/.test(name) || isAbsolute(name);
	if (!isPath) {
		return `${name}/${FOLDER}`;
	}
	const path = slashes(relative(from, components));
	return path.startsWith(".") ? path : `./${path}`;
}
