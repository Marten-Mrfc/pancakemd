import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nativePackage } from "../../packages/pancakemd/src/native";
import manifest from "../../packages/pancakemd/package.json";
import { TARGETS, machineCodeIn, programName } from "../../scripts/targets";

const PACKAGE = join(import.meta.dir, "../../packages/pancakemd");
const COMPILE = join(PACKAGE, "../../scripts/compile.ts");
const TIMEOUT = 60_000;
/** Machine code only works in the version of Bun that made it, and an install brings this one. */
const isBundledVersion = Bun.version === manifest.optionalDependencies["@oven/bun-linux-x64"];
let root: string;

async function run(command: string[], cwd: string, path = process.env.PATH, more: Record<string, string> = {}): Promise<string> {
	const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^path$/i.test(name)));
	const proc = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe", env: { ...env, PATH: path, NO_COLOR: "1", ...more } });
	const [output, errors, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	if (code !== 0) {
		throw new Error(`${command.join(" ")} failed\n${output}${errors}`);
	}
	return output + errors;
}

/** A project outside the repository that installs the package as npm would deliver it. */
beforeAll(async () => {
	root = mkdtempSync(join(tmpdir(), "pancakemd-packed-"));
	const project = join(root, "project");
	mkdirSync(join(project, "content"), { recursive: true });
	await run(["bun", "pm", "pack", "--destination", root], PACKAGE);
	const archive = readdirSync(root).find((file) => file.endsWith(".tgz"));
	writeFileSync(
		join(project, "package.json"),
		JSON.stringify({ name: "small-docs", scripts: { build: "pancakemd build" }, dependencies: { pancakemd: `file:../${archive}` } }),
	);
	writeFileSync(join(project, "content/index.md"), "# Small docs\n\n:::tip\nHello.\n:::\n\n```ts\nconst a = 1;\n```\n");
	mkdirSync(join(project, "components"));
	writeFileSync(
		join(project, "components/Footer.tsx"),
		'import { raw, type LayoutProps } from "pancakemd";\nimport Default from "pancakemd/theme/Footer";\nexport default (props: LayoutProps) => <><Default {...props} />{raw("<b>Own</b>")}</>;\n',
	);
	writeFileSync(
		join(project, "components/Lamp.client.ts"),
		'import { behavior } from "pancakemd/client";\nexport default behavior(".lamp", (lamp) => lamp.append("My lamp"));\n',
	);
	await run(["bun", "install"], project);
}, TIMEOUT);

afterAll(() => rmSync(root, { recursive: true, force: true }));

test("a project with one Markdown file builds from the packed package", async () => {
	const project = join(root, "project");
	const output = await run(["bun", "run", "build"], project);
	expect(output).toContain("Built 1 page");
	expect(readdirSync(project).sort()).toEqual(["bun.lock", "components", "content", "dist", "node_modules", "package.json"]);
	const html = readFileSync(join(project, "dist/index.html"), "utf8");
	expect(html).toContain("pc-aside-tip");
	// Its component gets the modules that already run, or this would be escaped.
	expect(html).toContain("<b>Own</b>");
	for (const file of ["_pancakemd/assets", "404.html", "llms.txt", "robots.txt"]) {
		expect(existsSync(join(project, "dist", file))).toBe(true);
	}
}, TIMEOUT);

test("a script of the site joins the ready-made one of every page, and shares its modules", () => {
	const assets = join(root, "project/dist/_pancakemd/assets");
	const files = readdirSync(assets, { recursive: true, encoding: "utf8" });
	const client = readFileSync(join(assets, files.find((file) => file.endsWith("client.js")) ?? ""), "utf8");
	expect(client).toContain("My lamp");
	expect(client.split("must export behavior(").length).toBe(2);
	expect(client).toMatch(/export\{.*\bas behavior\b/);
	expect(files.some((file) => file.endsWith("Guide.js"))).toBe(true);
});

test("the package has its code ready to run, and the repository keeps none of it", () => {
	const installed = join(root, "project/node_modules/pancakemd/compiled");
	expect(readdirSync(installed).sort()).toEqual(["CHANGELOG.md", "cli.js", "modules.js", "modules.js.jsc", "package.json", "theme.json", "worker.js"]);
	expect(readFileSync(join(installed, "modules.js"), "utf8").includes(PACKAGE)).toBe(false);
	expect(existsSync(join(PACKAGE, "compiled"))).toBe(false);
});

test("the command works for someone who has Node but not Bun", async () => {
	const project = join(root, "project");
	const node = join(root, "node-only");
	mkdirSync(node);
	if (process.platform === "win32") {
		copyFileSync(Bun.which("node") ?? "", join(node, "node.exe"));
	} else {
		symlinkSync(Bun.which("node") ?? "", join(node, "node"));
	}
	const output = await run([join(node, "node"), "node_modules/pancakemd/bin/pancakemd.cjs", "build"], project, node);
	expect(output).toContain("Built 1 page");
	const made = await run([join(node, "node"), "node_modules/pancakemd/bin/pancakemd.cjs", "new", "../made"], project, node);
	expect(made).toContain("npm install");
	const added = await run([join(node, "node"), "node_modules/pancakemd/bin/pancakemd.cjs", "add", "faq"], project, node);
	expect(added).toContain("Added faq");
}, TIMEOUT);

test("the package has no tests or development files in it", async () => {
	const files = readdirSync(join(root, "project/node_modules/pancakemd"), { recursive: true, encoding: "utf8" });
	expect(files.filter((file) => /\.test\.|(^|\/)(test|\.sites|\.tmp)(\/|$)|\.map$/.test(file))).toEqual([]);
});

test("the file for a GitHub release has an engine for every system and leads new sites to itself", async () => {
	const artifacts = join(root, "artifacts");
	const engine = nativePackage().replace("@pancakemd/", "");
	for (const { name } of TARGETS) {
		mkdirSync(join(artifacts, name), { recursive: true });
		writeFileSync(join(artifacts, name, "THIRD_PARTY.md"), "# Third-party material\n");
		if (name === engine) {
			copyFileSync(join(PACKAGE, "native/pancakemd.node"), join(artifacts, name, "pancakemd.node"));
		} else {
			writeFileSync(join(artifacts, name, "pancakemd.node"), name);
		}
	}
	await run(["bun", COMPILE, "--machine-code", join(artifacts, engine)], root);
	const [program = ""] = machineCodeIn(join(artifacts, engine));
	await run(["bun", join(PACKAGE, "../../scripts/release-package.ts"), artifacts, join(root, "release")], root);
	const [archive = ""] = readdirSync(join(root, "release"));
	const project = join(root, "from-release");
	mkdirSync(project);
	writeFileSync(join(project, "package.json"), JSON.stringify({ name: "docs", dependencies: { pancakemd: `file:../release/${archive}` } }));
	await run(["bun", "install"], project);
	expect(readdirSync(join(project, "node_modules/pancakemd/native")).filter((file) => file.endsWith(".node")).sort()).toEqual(
		TARGETS.map(({ name }) => `${name}.node`).sort(),
	);
	const started = await run(["bun", "x", "pancakemd", "new", "."], project);
	expect(started).toContain("npx pancakemd dev");
	expect(started).not.toContain("npm install");
	expect(existsSync(join(project, "node_modules/pancakemd/native", `${engine}-${program}`))).toBe(true);
	const versions = (env: Record<string, string>) => run(["bun", "x", "pancakemd", "doctor"], project, undefined, env);
	expect((await versions({})).includes("as machine code")).toBe(isBundledVersion);
	expect(await versions({})).not.toContain("inside it");
	expect(await versions({ PANCAKEMD_MACHINE_CODE: "0" })).not.toContain("as machine code");
	expect(await run(["bun", "x", "pancakemd", "build"], project)).toContain("Built 1 page");
	await run(["bun", "x", "pancakemd", "new", "other"], project);
	expect(JSON.parse(readFileSync(join(project, "other/package.json"), "utf8")).dependencies.pancakemd).toEndWith(`/${archive}`);
}, TIMEOUT);

test("the program of a package on npm works without Bun, and says when it needs it", async () => {
	if (!isBundledVersion) {
		return;
	}
	const made = join(root, "made-program");
	const site = join(root, "program");
	mkdirSync(made);
	await run(["bun", COMPILE, "--program", made], root);
	mkdirSync(join(site, "content"), { recursive: true });
	mkdirSync(join(site, "components"));
	writeFileSync(join(site, "content/index.mdx"), "# Program\n\n<Lamp />\n");
	writeFileSync(join(site, "components/Lamp.tsx"), 'import { createHash } from "node:crypto";\nexport default () => <b>{createHash("md5").update("a").digest("hex")}</b>;\n');
	const start = (command: string, path = root) =>
		run([join(made, programName(process.platform)), command], site, path, { PANCAKEMD_CODE: join(root, "from-release/node_modules/pancakemd/compiled") });
	expect(await start("doctor")).toContain("inside it, as machine code");
	expect(await start("build")).toContain("Built 1 page");
	expect(readFileSync(join(site, "dist/index.html"), "utf8")).toContain("0cc175b9c0f1b6a831c399e269772661");
	writeFileSync(join(site, "pancakemd.config.ts"), "const push = Array.prototype.push;\nArray.prototype.push = function (...items) { return push.apply(this, items); };\nexport default {};\n");
	await expect(start("build")).rejects.toThrow("Install Bun from https://bun.sh");
	expect(await start("build", process.env.PATH)).toContain("Built 1 page");
}, TIMEOUT);

test("machine code goes back to JavaScript for a package on many pages, and says the same", async () => {
	const site = join(root, "many");
	const packages = join(site, "node_modules");
	mkdirSync(join(site, "content"), { recursive: true });
	mkdirSync(join(site, "components"));
	mkdirSync(join(packages, "lamp"), { recursive: true });
	writeFileSync(join(packages, "lamp/package.json"), '{ "name": "lamp", "main": "index.js" }');
	writeFileSync(join(packages, "lamp/index.js"), "exports.lamp = typeof pancakemdWorker;\n");
	writeFileSync(join(site, "components/Lamp.tsx"), 'import { lamp } from "lamp";\nexport default () => <b>worker: {lamp}</b>;\n');
	const build = async (pages: number) => {
		for (let i = 0; i < pages; i++) {
			writeFileSync(join(site, `content/page-${i}.mdx`), `# Page ${i}\n\n<Lamp />\n`);
		}
		const installed = join(root, "from-release/node_modules/pancakemd/bin/pancakemd.cjs");
		const output = await run([Bun.which("node") ?? "node", installed, "build"], site);
		expect(output.split("PancakeMD v").length).toBe(2);
		expect(output).toContain(`Built ${pages} page`);
		return readFileSync(join(site, "dist/page-0/index.html"), "utf8");
	};
	expect((await build(1)).includes("worker: string")).toBe(isBundledVersion);
	expect(await build(200)).toContain("worker: undefined");
}, TIMEOUT);
