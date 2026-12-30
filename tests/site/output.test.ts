import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { START } from "../support/cli";
import { page, testSite } from "../support/site";

function run(cwd: string, args: string[]): string {
	const { FORCE_COLOR: _color, GITHUB_ACTIONS: _actions, ...env } = process.env;
	const { stdout, stderr } = Bun.spawnSync([...START, ...args], { cwd, env: { ...env, NO_COLOR: "1" } });
	return stdout.toString() + stderr.toString();
}

const names = Array.from({ length: 14 }, (_, i) => `gone-${i}`);

test("check shows a few problems of a kind with their source, and every other one on a line of its own", () => {
	const site = testSite({ "content/index.md": page(names.map((name) => `[${name}](./${name}.md)`).join("\n\n")) });
	const output = run(site.root, ["check"]);
	expect(names.filter((name) => !output.includes(`links to ./${name}.md`))).toEqual([]);
	expect(output.match(/━+\n/g)?.length).toBe(3);
	expect(output).toContain("11 more like this  link/missing-page");
	expect(output).toMatch(/^ +\d+ │ links to \.\/gone-13\.md, which does not exist$/m);
});

test("build names the first problems and tells where the others are", () => {
	const site = testSite({ "content/index.md": page(names.map((name) => `[${name}](./${name}.md)`).join("\n\n")) });
	expect(run(site.root, ["build"])).toContain("… and 4 other problems. Run pancakemd check to see them all");
});

test("eject lists the components, or those with a script or styles", () => {
	const site = testSite({ "content/index.md": page("Hi"), "components/Footer.css": ".x{}" });
	const all = run(site.root, ["eject"]);
	expect(all).toMatch(/^  ✓ Footer$/m);
	expect(all).toMatch(/^  ~ Sidebar$/m);
	expect(all).toMatch(/^    Tab$/m);
	const scripts = run(site.root, ["eject", "--script"]);
	expect(scripts).toMatch(/^    Tabs$/m);
	expect(scripts).not.toMatch(/^    Tab$/m);
});

test("doctor tells what is wrong with the config without its path", () => {
	const site = testSite({ "content/index.md": page("Hi"), "pancakemd.config.json": '{ "titel": "x" }' });
	expect(run(site.root, ["doctor"])).toMatch(/╰ unknown option titel/);
});

test("Tab completes commands, options, components and examples", () => {
	const words = (...typed: string[]) => run(process.cwd(), ["complete", "--", ...typed.slice(0, -1), `:${typed.at(-1)}`]).split("\n").filter(Boolean).map((line) => line.split("\t")[0]);
	expect(words("bu")).toEqual(["build"]);
	expect(words("build", "--s")).toEqual(["--site", "--sizes", "--strict"]);
	expect(words("build", "--strict", "--s")).toEqual(["--site", "--sizes"]);
	expect(words("eject", "foo")).toEqual(["Footer"]);
	expect(words("new", "--example", "l")).toEqual(["library"]);
	expect(words("dev", "do")).toEqual([]);
	expect(words("build", "--out", "d")).toEqual([]);
});

test("every problem has its kind explained in the documentation", async () => {
	const root = join(import.meta.dir, "../..");
	const text = await Bun.file(join(root, "docs/content/reference/08-problems.md")).text();
	const folders = ["crates/core/src", "packages/pancakemd/src"].map((dir) => join(root, dir));
	const kinds = [...text.matchAll(/^## (\w+)$/gm)].map(([, kind]) => kind);
	const code = new RegExp(`"((?:${kinds.join("|")})/[a-z]+(?:-[a-z]+)*)"`, "g");
	const files = folders.flatMap((dir) => [...new Bun.Glob("**/*.{rs,ts}").scanSync({ cwd: dir, absolute: true })]);
	const codes = new Set((await Promise.all(files.map((file) => Bun.file(file).text()))).flatMap((source) => [...source.matchAll(code)].map(([, name]) => name as string)));
	const others = /^(image\/(png|jpeg|gif|webp)|config\/unknown)$/;
	expect([...codes].filter((name) => !others.test(name) && !text.includes(`\`${name}\``)).sort()).toEqual([]);
	const written = files.map((file) => readFileSync(file, "utf8")).join("\n");
	expect([...written.matchAll(/(?:code: |Diagnostic::(?:warning|error)\(\s*)"(\w+)\//g)].map(([, kind]) => kind).filter((kind) => !kinds.includes(kind))).toEqual([]);
});
