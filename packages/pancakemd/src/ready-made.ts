import { join, relative, sep } from "node:path";
import { PACKAGE } from "./package-dir";

/** What `scripts/compile.ts` makes of the default theme ahead of time. Files are named by path in the package. */
export interface ReadyMade {
	/** Styles in their layer, minified. */
	styles: Record<string, string>;
	/** The first element that a style or script is for. */
	selectors: Record<string, string>;
	/** The scripts of a site without scripts of its own, and what they are made of. */
	scripts: ReadyParts & { files: ReadyScript[] };
	/** The same scripts as the one file of dev. */
	devScript: ReadyParts & { code: string };
}

interface ReadyParts {
	/** The files in it, by which part of the site needs them. */
	of: string;
	/** The modules that others can take from the script of every page. */
	exports: string[];
}

export interface ReadyScript {
	name: string;
	code: string;
	/** Short texts between quotes, which can be the names of interface texts. */
	quoted: string[];
	/** The names of the files that it imports at once. */
	imports: string[];
}

let read: (() => ReadyMade) | undefined;

/** Only the published package has it, where the theme never changes. */
export function useReadyMade(load: () => ReadyMade): void {
	let found: ReadyMade | undefined;
	read = () => (found ??= load());
}

export function readyStyle(file: string): string | undefined {
	return read?.().styles[inPackage(file)];
}

export function readySelector(file: string): string | undefined {
	return read?.().selectors[inPackage(file)];
}

export function readyScripts(of: string): ReadyMade["scripts"] | undefined {
	const scripts = read?.().scripts;
	return scripts?.of === of ? scripts : undefined;
}

export function readyDevScript(of: string): ReadyMade["devScript"] | undefined {
	const script = read?.().devScript;
	return script?.of === of ? script : undefined;
}

export function isInPackage(file: string): boolean {
	return file.startsWith(PACKAGE + sep);
}

export function inPackage(file: string): string {
	return relative(PACKAGE, file).replaceAll(sep, "/");
}
