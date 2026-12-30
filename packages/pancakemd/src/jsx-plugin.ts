import { readFileSync } from "node:fs";
import { plugin } from "bun";
import { JSX_PRAGMA } from "./jsx-pragma";

let installed = false;

export function installJsxPlugin(): void {
	if (installed) {
		return;
	}
	installed = true;
	plugin({
		name: "pancakemd-jsx",
		setup(build) {
			build.onLoad({ filter: /\.[jt]sx$/ }, (args) => ({
				contents: JSX_PRAGMA + readFileSync(args.path, "utf8"),
				loader: args.path.endsWith(".jsx") ? "jsx" : "tsx",
			}));
		},
	});
}
