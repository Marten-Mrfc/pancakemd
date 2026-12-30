import { posix, sep } from "node:path";

const ATTEMPTS = 10;

export class PortInUseError extends Error {
	constructor(readonly port: number) {
		super(`port ${port} is already in use`);
	}
}

/**
 * The path a browser asks for, or undefined when it is not valid. It starts with one slash, because a redirect to
 * `//name/` would go to another website.
 */
export function decodePath(url: string): string | undefined {
	try {
		return decodeURIComponent(new URL(url).pathname).replace(/^\/{2,}/, "/");
	} catch {
		return undefined;
	}
}

/**
 * The path in a folder, without `..`. Windows takes backslashes too, so they have to be slashes before that, or an
 * address could leave the folder. On other systems a name can have one.
 */
export function pathInFolder(path: string): string {
	return posix.normalize(`/${sep === "\\" ? path.replaceAll("\\", "/") : path}`);
}

export function listen<T>(port: number, strict: boolean, start: (port: number) => T): T {
	const last = strict ? port : port + ATTEMPTS - 1;
	for (let candidate = port; candidate <= last; candidate++) {
		try {
			return start(candidate);
		} catch (error) {
			if ((error as { code?: string }).code !== "EADDRINUSE") {
				throw error;
			}
		}
	}
	throw new PortInUseError(port);
}
