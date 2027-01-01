import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FOLDER = join(import.meta.dir, "../.tmp/samples");
const SETTINGS = { extends: "../../tsconfig.json", include: ["*.ts", "*.tsx"], exclude: [], compilerOptions: { noEmit: true, noImplicitAny: false } };
/** An example with the marks of a conflict, and packages that are made up. */
const LEFT_OUT = /^<<<<<<<|from "@acme\//m;

/** What TypeScript says about the configs and components that the pages show, as if a reader copied them. */
export async function sampleProblems(pages: Record<string, string>): Promise<{ count: number; problems: string[] }> {
	rmSync(FOLDER, { recursive: true, force: true });
	mkdirSync(FOLDER, { recursive: true });
	const places = new Map<string, string>();
	for (const [page, text] of Object.entries(pages)) {
		for (const { 1: indent = "", 3: end = "", 4: body = "", index } of text.matchAll(/^([ \t]*)(`{3,})(tsx?) title="(?:pancakemd\.config|components\/)[^\n]*\n([\s\S]*?)^\1\2[ \t]*$/gm)) {
			if (LEFT_OUT.test(body)) {
				continue;
			}
			const code = body.replace(new RegExp(`^${indent}`, "gm"), "");
			const isShort = code.includes("defineConfig") && !code.includes("import { defineConfig");
			const file = `sample-${places.size + 1}.${end}`;
			places.set(file, `${page}:${text.slice(0, index).split("\n").length}`);
			writeFileSync(join(FOLDER, file), `${isShort ? 'import { defineConfig } from "pancakemd"; ' : ""}${code}`);
		}
	}
	writeFileSync(join(FOLDER, "tsconfig.json"), JSON.stringify(SETTINGS));
	const run = Bun.spawn([process.execPath, "x", "tsc", "-p", FOLDER, "--pretty", "false"], { cwd: join(import.meta.dir, ".."), stdout: "pipe" });
	const output = await new Response(run.stdout).text();
	const problems = output.split("\n").filter((line) => /\berror TS/.test(line)).map((line) => line.replace(/^.*?(sample-\d+\.tsx?)/, (_, file: string) => places.get(file) ?? file));
	return { count: places.size, problems };
}
