import { resolve } from "node:path";
import { chosenAddress, installedAddress } from "./editors";
import { displayPath } from "./paths";
import { features, hyperlink } from "./terminal";

type Environment = Record<string, string | undefined>;

/** Makes the address of a file, at a place in it. A folder has no place. */
export type Addresses = (path: string, line?: number, column?: number) => string;

const isPlace = (value?: number): value is number => value !== undefined && value > 0;

/**
 * Which addresses open a file from this terminal. The terminals of VS Code and Zed open files themselves, each with its
 * own way to write the line. Another terminal hands the address to the system, so there it names the editor.
 */
export function addressesFor(env: Environment, editors: { chosen?: string; installed: () => string | undefined }): Addresses | undefined {
	const pathOf = (path: string) => Bun.pathToFileURL(path).pathname;
	const place = (line?: number, column?: number) => (isPlace(line) ? `:${line}${isPlace(column) ? `:${column}` : ""}` : "");
	const distro = env.WSL_DISTRO_NAME;
	const isRemote = Boolean(env.SSH_CONNECTION);
	if (env.TERM_PROGRAM === "zed" && (isRemote || !editors.chosen || editors.chosen === "zed://file")) {
		return (path, line, column) => `file://${pathOf(path)}${place(line, column)}`;
	}
	const isVsCode = env.TERM_PROGRAM === "vscode";
	if (isVsCode && (isRemote || editors.chosen !== "zed://file")) {
		return (path, line, column) => `file://${pathOf(path)}${place(line, column).replace(":", "#")}`;
	}
	if (isRemote) {
		return undefined;
	}
	let installed: string | undefined | null = null;
	const file = (path: string) => `file://${distro ? `wsl.localhost/${distro}` : ""}${pathOf(path)}`;
	return (path, line, column) => {
		if (!isPlace(line)) {
			return file(path);
		}
		installed = installed === null ? (editors.chosen ?? editors.installed()) : installed;
		if (!installed || (distro && installed === "zed://file")) {
			return file(path);
		}
		const start = distro ? installed.replace(/file$/, `vscode-remote/wsl+${distro}`) : installed;
		return `${start}${pathOf(path)}${place(line, column)}`;
	};
}

let addresses: Addresses | undefined | null = null;

function link(text: string, path: string, line?: number, column?: number): string {
	if (addresses === null) {
		const { env } = process;
		addresses = features().links ? addressesFor(env, { chosen: chosenAddress(), installed: installedAddress }) : undefined;
	}
	return addresses ? hyperlink(text, addresses(resolve(path), line, column)) : text;
}

/** Text that opens a file in the reader's editor when they click on it. */
export function fileLink(text: string, path: string, line = 1, column?: number): string {
	return link(text, path, line, column);
}

/** The path of a file as people write it, which opens it. */
export function linkedPath(path: string): string {
	return fileLink(displayPath(path), path);
}

/** The path of a folder, which opens it in the terminal's editor or the file manager. */
export function linkedFolder(path: string): string {
	return link(displayPath(path), path);
}
