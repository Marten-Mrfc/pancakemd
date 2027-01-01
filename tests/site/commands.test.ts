import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { annotation, check } from "../../packages/pancakemd/src/commands/check";
import { checkExternalLinks } from "../../packages/pancakemd/src/commands/external-links";
import { packageCommands } from "../../packages/pancakemd/src/commands/starter.js";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { build } from "pancakemd/api";
import { START } from "../support/cli";
import { page, testSite } from "../support/site";

const TSC = join(import.meta.dir, "../../node_modules/.bin/tsc");

/** What somebody sees who gives `answers` to the questions, one after the other. */
async function atTerminal(cwd: string, args: string[], answers: string[]): Promise<string> {
	const { GITHUB_ACTIONS: _actions, CI: _ci, ...env } = process.env;
	let output = "";
	let asked = 0;
	const proc = Bun.spawn([...START, ...args], {
		cwd,
		env: { ...env, NO_COLOR: "1", TERM: "xterm" },
		terminal: {
			cols: 100,
			rows: 40,
			data(terminal, data) {
				output += new TextDecoder().decode(data);
				if (output.split("Y/n").length - 1 > asked) {
					asked++;
					terminal.write(answers.shift() ?? "\x03");
				}
			},
		},
	});
	await proc.exited;
	return output;
}

async function run(cwd: string, command: string[], env: Record<string, string> = {}): Promise<{ code: number; output: string }> {
	const { GITHUB_ACTIONS: _ci, ...rest } = process.env;
	const proc = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe", env: { ...rest, NO_COLOR: "1", ...env } });
	const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
	return { code, output: out + err };
}

const pancakemd = (cwd: string, args: string[], env?: Record<string, string>) => run(cwd, [...START, ...args], env);

describe("check", () => {
	const mistakes = {
		"content/index.md": page("## Fine\n\n#### Too deep\n\n![](logo.svg)\n\n![Logo](logo.svg)\n\n[Gone](missing.md)\n\n:var[used]"),
		"content/logo.svg": "<svg/>",
		"variables.yml": "used: 1\nforgotten: 2\n",
	};

	test("finds what a build lets through, with the place", async () => {
		const project = testSite(mistakes);
		const problems = await check(project.root, { quiet: true });
		const codes = problems.map((problem) => problem.code);
		expect(codes).toContain("heading/skipped-level");
		expect(codes).toContain("variables/unused");
		expect(codes.filter((code) => code === "image/no-alt")).toHaveLength(1);
		expect(codes.some((code) => code.startsWith("link/"))).toBe(true);
		expect(problems.find((problem) => problem.code === "heading/skipped-level")?.line).toBe(7);
		expect(problems.find((problem) => problem.code === "variables/unused")?.line).toBe(2);
	});

	test("leaves out codes and groups on request", async () => {
		const project = testSite(mistakes);
		const problems = await check(project.root, { quiet: true, skip: ["heading", "image/no-alt", "link"] });
		expect(problems.map((problem) => problem.code)).toEqual(["variables/unused"]);
	});

	test("fails with a mistake, passes without, and writes nothing", async () => {
		const project = testSite(mistakes);
		expect((await pancakemd(project.root, ["check"])).code).toBe(1);
		const skipped = await pancakemd(project.root, ["check", "--skip", "heading,image,link,variables"]);
		expect(skipped.code).toBe(0);
		expect(skipped.output).toContain("no problems");
		expect(existsSync(join(project.root, "dist"))).toBe(false);
	});

	test("--json prints only JSON, and GitHub gets annotations", async () => {
		const project = testSite(mistakes);
		const json = await pancakemd(project.root, ["check", "--json"], { GITHUB_ACTIONS: "true" });
		const problems = JSON.parse(json.output) as { file: string }[];
		expect(problems.map((problem) => problem.file)).toContain("content/index.md");
		const github = await pancakemd(project.root, ["check"], { GITHUB_ACTIONS: "true" });
		expect(github.output).toContain("::warning file=content/index.md,line=7,");
	});

	test("annotations escape what GitHub reads as syntax", () => {
		const line = annotation({ level: "error", code: "a/b", message: "100%\nsure", file: "a,b:c.md", line: 3 });
		expect(line).toBe("::error file=a%2Cb%3Ac.md,line=3,title=a/b::100%25%0Asure");
	});
});

describe("check --external", () => {
	let restore = () => {};
	afterEach(() => restore());

	test("tells gone from unsure, asks each address once and remembers good ones", async () => {
		const asked: string[] = [];
		const answers: Record<string, number> = { "/ok": 200, "/gone": 404, "/busy": 429, "/no-head": 200 };
		const fake = spyOn(globalThis, "fetch").mockImplementation((async (input: string, init?: RequestInit) => {
			const { hostname, pathname } = new URL(input);
			asked.push(`${init?.method} ${pathname}`);
			if (hostname === "nowhere.dev") {
				throw Object.assign(new Error("no"), { code: "ENOTFOUND" });
			}
			return new Response(null, { status: pathname === "/no-head" && init?.method === "HEAD" ? 405 : answers[pathname] });
		}) as unknown as typeof fetch);
		restore = () => fake.mockRestore();
		const project = testSite({ "content/index.md": page("Hi.") });
		const config = await loadConfig(project.root);
		const urls = [...Object.keys(answers).map((path) => `https://site.dev${path}`), "https://nowhere.dev/", "http://localhost:3000/", "https://example.com/x"];
		const links = new Map(urls.map((url) => [url, { url, pages: ["index.md", "b.md"] }]));

		const first = await checkExternalLinks(links, config, () => {});
		expect(first.problems.map(({ message, file }) => `${file} ${message}`).sort()).toEqual([
			"b.md https://nowhere.dev/ has no website behind it",
			"b.md https://site.dev/gone answers 404",
			"index.md https://nowhere.dev/ has no website behind it",
			"index.md https://site.dev/gone answers 404",
		]);
		expect(first.unsure).toBe(1);
		expect(asked.filter((entry) => entry.endsWith("/ok"))).toEqual(["HEAD /ok"]);

		asked.length = 0;
		await checkExternalLinks(links, config, () => {});
		expect(asked.filter((entry) => /ok|no-head/.test(entry))).toEqual([]);
		expect(asked).toContain("HEAD /gone");
	});
});

test("the name of a command in another tool gets the one it has here", async () => {
	const { root } = testSite({});
	expect((await pancakemd(root, ["serve"])).output).toContain("Here it is pancakemd dev.");
	expect((await pancakemd(root, ["deploy"])).output).toContain("guide/publishing/");
	expect((await pancakemd(root, ["biuld"])).output).toContain("Did you mean build?");
});

describe("new", () => {
	test("makes a site that builds without warnings", async () => {
		const project = testSite({});
		const made = await pancakemd(project.root, ["new", "My Docs"]);
		expect(made.code).toBe(0);
		expect(made.output).toContain('cd "My Docs"');
		const root = join(project.root, "My Docs");
		expect(readdirSync(root).sort()).toEqual([".gitignore", "content", "package.json"]);
		expect(await project.read("My Docs/.gitignore")).toBe("node_modules\ndist\n");
		expect(JSON.parse(await project.read("My Docs/package.json")).name).toBe("my-docs");
		const built = await pancakemd(root, ["build", "--strict"]);
		expect(built.output).toContain("Built 1 page");
		expect(built.code).toBe(0);
	});

	test("never changes files that are there", async () => {
		const project = testSite({ "app/package.json": '{ "name": "app" }', "site/content/index.md": "# Mine\n" });
		expect((await pancakemd(project.root, ["new"])).output).toContain("not empty");
		const added = await pancakemd(project.root, ["new", "app"]);
		expect(added.output).toContain("pancakemd dev");
		expect(await project.read("app/package.json")).toBe('{ "name": "app" }');
		const refused = await pancakemd(project.root, ["new", "site"]);
		expect(refused.code).toBe(1);
		expect(await project.read("site/content/index.md")).toBe("# Mine\n");
	});

	test("fills a content folder that is empty", async () => {
		const project = testSite({ "docs/content/.gitkeep": "" });
		expect((await pancakemd(project.root, ["new", "docs"])).code).toBe(0);
		expect(await project.read("docs/content/index.md")).toContain("# Docs");
	});

	test.skipIf(process.platform === "win32")("asks somebody at a terminal, also when there are no pages yet", async () => {
		const project = testSite({ "empty/notes.txt": "" });
		const refused = await atTerminal(join(project.root, "empty"), [], ["n"]);
		expect(refused).toContain("Make a site here?");
		expect(readdirSync(join(project.root, "empty"))).toEqual(["notes.txt"]);
		const made = await atTerminal(join(project.root, "empty"), [], ["y", "n"]);
		expect(made).toContain("start the site now? no");
		expect(made).toContain("run dev");
		expect(await project.read("empty/content/index.md")).toContain("# Empty");
	});

	test.skipIf(process.platform === "win32")("takes no answer from the next command, pasted along", async () => {
		const project = testSite({ "readme.txt": "" });
		const pasted = await atTerminal(project.root, ["new", "notes"], ["cd notes\x03"]);
		expect(pasted).toContain("start the site now?");
		expect(pasted).not.toContain("now? no");
	});

	test("names the commands of the package manager in use", () => {
		expect(packageCommands("pnpm/10.0.0 node/v24")).toEqual({ add: "pnpm add", install: "pnpm install", dev: "pnpm run dev" });
		expect(packageCommands("npm/11.0.0 node/v24").add).toBe("npm install");
	});
});

describe("eject", () => {
	const content = { "content/index.md": page(":::tip\nHello.\n:::\n\n<Tabs>\n<Tab label=\"A\">a</Tab>\n</Tabs>") };

	test("a wrapped or copied component renders the same as the default", async () => {
		const project = testSite(content);
		await project.build();
		const before = project.out("index.html").replace(/\?v=\w+|\.[\w-]{8,}\.(js|css)/g, "");
		for (const flags of [[], ["--full"]]) {
			expect((await pancakemd(project.root, ["eject", "aside", "Tabs", "Footer", ...flags])).code).toBe(0);
			await project.build();
			expect(project.out("index.html").replace(/\?v=\w+|\.[\w-]{8,}\.(js|css)/g, "")).toBe(before);
			for (const name of ["Aside", "Tabs", "Footer"]) {
				project.remove(`components/${name}.tsx`);
			}
		}
	}, 30_000);

	test("started files pass the type-check", async () => {
		const project = testSite({
			...content,
			"tsconfig.json": '{ "extends": "pancakemd/tsconfig", "compilerOptions": { "types": [] }, "include": ["components", "*.ts"] }',
			"pancakemd.config.ts": 'import { defineConfig } from "pancakemd";\n\nexport default defineConfig({ title: "Site" });\n',
		});
		const theme = readdirSync(join(import.meta.dir, "../../packages/pancakemd/theme"));
		const named = (end: string) => theme.flatMap((file) => (/^[A-Z]/.test(file) && file.endsWith(end) ? [file.slice(0, -end.length)] : []));
		const made = await pancakemd(project.root, ["eject", ...named(".tsx")]);
		const scripts = await pancakemd(project.root, ["eject", "--script", ...named(".client.ts")]);
		expect([made.code, scripts.code]).toEqual([0, 0]);
		expect((await run(project.root, [TSC, "--noEmit", "-p", "."])).output).toBe("");
	}, 60_000);

	test("keeps your file, and explains a wrong name", async () => {
		const project = testSite({ ...content, "components/Aside.tsx": "mine" });
		const again = await pancakemd(project.root, ["eject", "Aside"]);
		expect(again.code).toBe(1);
		expect(again.output).toContain("already exists");
		expect(await project.read("components/Aside.tsx")).toBe("mine");
		expect((await pancakemd(project.root, ["eject", "Asid"])).output).toContain("Did you mean Aside?");
		expect((await pancakemd(project.root, ["eject", "Aside", "--script"])).output).toContain("no browser script of its own");
	});

	test("--diff shows a copy whose default changed since", async () => {
		const project = testSite(content);
		const { output: made } = await pancakemd(project.root, ["eject", "--full", "Aside"]);
		expect(made).toContain("any update can change: asides\n");
		expect((await pancakemd(project.root, ["eject", "--diff"])).output).toContain("has not changed");
		const copy = await project.read("components/Aside.tsx");
		project.write("components/Aside.tsx", `${copy.replace(/\(\w+\)/, "(older)")}// my line\n`);
		const { output } = await pancakemd(project.root, ["eject", "--diff"]);
		expect(output).toContain("the default has changed");
		expect(output).toContain("-// my line");
	});
});

test("doctor tells what stops a site and what does not", async () => {
	const project = testSite({ "good/content/index.md": page("Hi."), "bad/pancakemd.config.json": '{ "port": "x" }', "empty/a.txt": "" });
	const good = await pancakemd(project.root, ["doctor", "good"]);
	expect(good.code).toBe(0);
	expect(good.output).toContain("No problems found");
	const bad = await pancakemd(project.root, ["doctor", "bad"]);
	expect(bad.code).toBe(1);
	expect(bad.output).toContain("port needs a whole number");
	expect((await pancakemd(project.root, ["doctor", "empty"])).output).toContain("pancakemd new");
});

test("--profile counts components without the time of the ones inside them", async () => {
	const project = testSite({
		"content/index.md": page("<Outer><Slow /></Outer>\n\n<Outer />"),
		"components/Slow.tsx": "export default () => { Bun.sleepSync(30); return <i />; };",
		"components/Outer.tsx": 'import { component } from "pancakemd/components";\nconst Slow = component("Slow");\nexport default () => <b><Slow /></b>;',
	});
	const { profile } = await build(project.root, { quiet: true, workers: 1, profile: true });
	expect(profile?.components.Slow?.count).toBe(3);
	expect(profile?.components.Slow?.millis).toBeGreaterThan(85);
	expect(profile?.components.Outer?.count).toBe(2);
	expect(profile?.components.Outer?.millis).toBeLessThan(20);
	expect(profile?.pages["index.md"]).toBeGreaterThan(85);
	expect((await project.build()).profile).toBeUndefined();
});
