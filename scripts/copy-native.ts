import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { TARGETS } from "./targets";

const root = join(import.meta.dir, "..");
const args = process.argv.slice(2);
const option = (name: string) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
};
const triple = option("--target");
const dir = triple ? join(root, "target", triple, "release") : join(root, "target/release");
const names = triple
	? TARGETS.filter((t) => t.triple === triple).map((t) => t.library)
	: ["libpancakemd_node.so", "libpancakemd_node.dylib", "pancakemd_node.dll"];
const source = names.map((name) => join(dir, name)).find(existsSync);
if (!source) {
	console.error(`native library not found in ${dir}, run cargo build --release -p pancakemd-node first`);
	process.exit(1);
}
const target = option("--out") ?? join(root, "packages/pancakemd/native/pancakemd.node");
mkdirSync(dirname(target), { recursive: true });
rmSync(target, { force: true });
copyFileSync(source, target);
console.log(`copied ${source} -> ${target}`);
