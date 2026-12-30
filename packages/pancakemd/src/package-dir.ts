import { join } from "node:path";

/** Set by the files that start the compiled modules. A bundler writes the place where it runs in `import.meta`. */
declare global {
	var pancakemdCode: string | undefined;
	/** The file to start workers with, in a program of machine code. */
	var pancakemdWorker: string | undefined;
}

/** The folder of the code that runs: `src`, or `compiled` in the published package. */
export const CODE: string = globalThis.pancakemdCode ?? import.meta.dir;

/** The folder of this package. */
export const PACKAGE: string = join(CODE, "..");

export const isCompiled: boolean = globalThis.pancakemdCode !== undefined;
