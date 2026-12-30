import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

/** Writes the licences of everything that is compiled into the engine: bun scripts/notices.ts <triple> <file>. */

interface Crate {
	id: string;
	name: string;
	version: string;
	license: string | null;
	repository: string | null;
	manifest_path: string;
	source: string | null;
}

interface Metadata {
	packages: Crate[];
	resolve: { nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[] };
}

const LICENSE = /^(licen[cs]e|copying|notice|unlicense)/i;
const NOT_COMPILED = new Set(["target", "tests", "examples", "benches", "node_modules"]);
/** How deep C code with a licence of its own lies in a crate, such as zstd in zstd-sys. */
const DEPTH = 3;

const [triple = "", target = ""] = process.argv.slice(2);
if (!triple || !target) {
	console.error("Usage: bun scripts/notices.ts <triple> <file>");
	process.exit(1);
}
const command = ["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", triple];
const result = Bun.spawnSync(command, { cwd: join(import.meta.dir, ".."), stderr: "inherit" });
if (!result.success) {
	process.exit(1);
}
const { packages, resolve } = JSON.parse(result.stdout.toString()) as Metadata;
/** Has our own changes, so it is in `crates/webp`. */
const CHANGED = "libwebp-sys";
const crates = compiled().filter(({ name, source }) => source !== null || name === CHANGED).sort((a, b) => a.name.localeCompare(b.name));
const texts = new Map<string, string[]>();
for (const crate of crates) {
	const name = `${crate.name} ${crate.version}`;
	const root = dirname(crate.manifest_path);
	const files = licenseFiles(root, DEPTH);
	if (files.length === 0) {
		texts.set(`No licence file in the package. Its terms are ${crate.license}, see ${crate.repository}.`, [name]);
	}
	for (const file of files) {
		const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n").trim();
		const place = dirname(relative(root, file)).replaceAll("\\", "/");
		texts.set(text, [...(texts.get(text) ?? []), place === "." ? name : `${name} (${place})`]);
	}
}
const list = crates.map(({ name, version, license, repository }) => `- ${name} ${version}: ${license}, ${repository}`);
const blocks = [...texts].map(([text, names]) => `## ${names.join(", ")}\n\n\`\`\`text\n${text}\n\`\`\``);
const intro = `# Third-party code in the PancakeMD engine

The engine is compiled from PancakeMD's own code (MIT) and the packages below. Their source code is at the addresses in the list and on https://crates.io.

Code is coloured with the grammars of VS Code. Where they come from and their licences are at the end.`;
const grammars = readFileSync(join(import.meta.dir, "../crates/highlight/NOTICE.md"), "utf8").trim();
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${[intro, list.join("\n"), ...blocks, grammars].join("\n\n")}\n`);
console.log(`wrote the licences of ${crates.length} packages to ${target}`);

/** What the engine needs when it runs, without tools that only build it. */
function compiled(): Crate[] {
	const byId = new Map(packages.map((crate) => [crate.id, crate]));
	const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
	const start = packages.find(({ name }) => name === "pancakemd-node");
	const queue = start ? [start.id] : [];
	const seen = new Set(queue);
	for (const id of queue) {
		for (const { pkg, dep_kinds: kinds } of nodes.get(id)?.deps ?? []) {
			if (!seen.has(pkg) && kinds.some(({ kind }) => kind === null)) {
				seen.add(pkg);
				queue.push(pkg);
			}
		}
	}
	return queue.flatMap((id) => byId.get(id) ?? []);
}

function licenseFiles(dir: string, depth: number): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			return depth > 1 && !NOT_COMPILED.has(entry.name) ? licenseFiles(path, depth - 1) : [];
		}
		return LICENSE.test(entry.name) ? [path] : [];
	});
}
