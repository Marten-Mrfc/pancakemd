import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { useDiagrams } from "./diagram";

const PACKAGE = "@mermanjs/node";

let loading: Promise<void> | undefined;

/** Loads the renderer if the site has installed it. Workers call this before the first page with a diagram. */
export function prepareDiagrams(root: string): Promise<void> {
	loading ??= load(root);
	return loading;
}

async function load(root: string): Promise<void> {
	const path = find(root);
	if (path) {
		await useDiagrams((await import(pathToFileURL(path).href)).createNodeEngine);
	}
}

function find(root: string): string | undefined {
	try {
		return Bun.resolveSync(PACKAGE, join(root, "/"));
	} catch {
		return undefined;
	}
}
