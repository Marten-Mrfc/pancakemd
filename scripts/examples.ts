#!/usr/bin/env bun
/** Builds every example site into a folder of the documentation, so that readers can open them. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { EXAMPLES, exampleNames } from "../packages/pancakemd/src/commands/new";

const PACKAGE = join(import.meta.dir, "../packages/pancakemd");
const { values } = parseArgs({ options: { out: { type: "string", default: "docs/dist/demo" }, site: { type: "string" }, base: { type: "string", default: "/demo/" } } });
const base = values.base.endsWith("/") ? values.base : `${values.base}/`;

for (const name of exampleNames()) {
	const root = mkdtempSync(join(tmpdir(), `pancakemd-example-${name}-`));
	cpSync(join(EXAMPLES, name), root, { recursive: true });
	mkdirSync(join(root, "node_modules"));
	symlinkSync(PACKAGE, join(root, "node_modules/pancakemd"), "junction");
	hide(join(root, "pancakemd.config.ts"));
	const site = values.site ? ["--site", values.site] : [];
	const command = [process.execPath, join(PACKAGE, "src/cli.ts"), "build", root, "--strict", "--out", resolve(values.out, name), "--base", `${base}${name}/`, ...site];
	const { exitCode } = Bun.spawnSync(command, { stdio: ["inherit", "inherit", "inherit"] });
	rmSync(root, { recursive: true, force: true });
	if (exitCode !== 0) {
		process.exit(exitCode);
	}
}

/** Who searches for a real product should not end up at one that is made up. A copy of an example is not hidden. */
function hide(config: string): void {
	const text = readFileSync(config, "utf8");
	if (!text.includes("searchEngines:")) {
		writeFileSync(config, text.replace("defineConfig({", "defineConfig({\n\tsearchEngines: false,"));
	}
}
