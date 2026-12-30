import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Runs a config file of another tool without that tool: every package it imports is replaced by a function
 * that gives back its first argument, so `defineConfig({ … })` is the options themselves.
 */
export async function runConfig(file: string): Promise<unknown> {
	const names = new Map<string, Set<string>>();
	const out = mkdtempSync(join(tmpdir(), "pancakemd-config-"));
	try {
		const built = await Bun.build({
			entrypoints: [file],
			target: "bun",
			format: "esm",
			outdir: out,
			naming: "config.mjs",
			throw: true,
			plugins: [
				{
					name: "without-packages",
					setup(build) {
						build.onResolve({ filter: /^[^./]/ }, ({ path, kind }) => {
							const isOwn = kind.startsWith("entry-point") || path.startsWith("node:") || /^[A-Za-z]:[\\/]/.test(path);
							return isOwn ? undefined : { path, namespace: "stand-in" };
						});
						build.onLoad({ filter: /\.[cm]?[jt]sx?$/, namespace: "file" }, ({ path }) => {
							const source = readFileSync(path, "utf8");
							collectNames(source, names);
							return { contents: withPlace(source, path), loader: path.endsWith("x") ? "tsx" : "ts" };
						});
						build.onLoad({ filter: /./, namespace: "stand-in" }, ({ path }) => {
							const exported = [...(names.get(path) ?? [])].map((name) => `export const ${name} = standIn;`);
							return { contents: [STAND_IN, ...exported].join("\n"), loader: "js" };
						});
					},
				},
			],
		});
		const entry = built.outputs[0]?.path ?? join(out, "config.mjs");
		const module = (await import(pathToFileURL(entry).href)) as { default?: unknown };
		const config = module.default ?? module;
		return typeof config === "function" ? await config({ mode: "production", command: "build" }) : config;
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
}

const STAND_IN = `const standIn = new Proxy(function () {}, {
	get: (_target, key) => (key === Symbol.toPrimitive ? () => "" : key === "then" ? undefined : key === Symbol.iterator ? function* () {} : typeof key === "symbol" ? undefined : standIn),
	apply: (_target, _self, args) => args[0] ?? standIn,
	construct: () => standIn,
});
export default standIn;`;

function collectNames(source: string, names: Map<string, Set<string>>): void {
	for (const [, list = "", path = ""] of source.matchAll(/import\s[^"';]*?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
		const known = names.get(path) ?? new Set();
		for (const part of list.split(",")) {
			const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0];
			if (name && name !== "default" && /^[\w$]+$/.test(name)) {
				known.add(name);
			}
		}
		names.set(path, known);
	}
}

/** The file runs from another folder, so words for its own place get the original value. */
function withPlace(source: string, path: string): string {
	return source
		.replaceAll(/\brequire\.resolve\(/g, "String(")
		.replaceAll(/\b(?:import\.meta\.dirname|import\.meta\.dir)\b/g, JSON.stringify(dirname(path)))
		.replaceAll(/\bimport\.meta\.url\b/g, JSON.stringify(pathToFileURL(path).href))
		.replaceAll(/(?<![\w.$]|(?:const|let|var)\s+)__dirname\b/g, JSON.stringify(dirname(path)));
}
